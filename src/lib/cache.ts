import { randomUUID } from "node:crypto";
import type { ZodType } from "zod";

import { env } from "../config/env.js";
import { redisClient } from "./redis.js";

type ReadyRedisClient = NonNullable<typeof redisClient>;

interface CacheOptions<T> {
  scope: string;
  key: string;
  schema: ZodType<T>;
  load: () => Promise<T>;
  shouldCache?: (value: T) => boolean;
}

const stats = {
  requests: 0,
  hits: 0,
  misses: 0,
  bypasses: 0,
  readErrors: 0,
  writeErrors: 0,
  invalidEntries: 0,
  dbLoads: 0,
};

function versionKey(scope: string): string {
  return `${env.cacheKeyPrefix}:${scope}:version`;
}

async function getScopeVersion(
  client: ReadyRedisClient,
  scope: string,
): Promise<string> {
  const key = versionKey(scope);
  const existing = await client.get(key);

  if (existing !== null) return existing;

  await client.set(key, randomUUID(), {
    condition: "NX",
  });

  const current = await client.get(key);

  if (current === null) {
    throw new Error("캐시 버전 키를 확인하지 못했습니다.");
  }

  return current;
}

function decodeCacheValue<T>(raw: string, schema: ZodType<T>) {
  try {
    return schema.safeParse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function getOrLoadJson<T>(options: CacheOptions<T>): Promise<T> {
  stats.requests += 1;

  const client = redisClient?.isReady ? redisClient : null;
  let cacheKey: string | undefined;

  if (!client) {
    stats.bypasses += 1;
  } else {
    try {
      const version = await getScopeVersion(client, options.scope);

      cacheKey =
        `${env.cacheKeyPrefix}:${options.scope}:` + `${version}:${options.key}`;

      const raw = await client.get(cacheKey);

      if (raw !== null) {
        const cached = decodeCacheValue(raw, options.schema);

        if (cached?.success && (options.shouldCache?.(cached.data) ?? true)) {
          stats.hits += 1;
          return cached.data;
        }

        stats.invalidEntries += 1;
      }

      stats.misses += 1;
    } catch {
      stats.readErrors += 1;
      cacheKey = undefined;
    }
  }

  stats.dbLoads += 1;
  const value = options.schema.parse(await options.load());

  if (
    cacheKey &&
    redisClient?.isReady &&
    (options.shouldCache?.(value) ?? true)
  ) {
    try {
      const serialized = JSON.stringify(value);

      if (serialized === undefined) {
        throw new Error("캐시 값을 직렬화하지 못했습니다.");
      }

      await redisClient.set(cacheKey, serialized, {
        expiration: {
          type: "EX",
          value: env.cacheTtlSeconds,
        },
      });
    } catch {
      stats.writeErrors += 1;
    }
  }

  return value;
}

export async function invalidateCacheScope(scope: string): Promise<boolean> {
  if (!redisClient?.isReady) return false;

  try {
    await redisClient.del(versionKey(scope));
    return true;
  } catch {
    stats.writeErrors += 1;
    return false;
  }
}

export function getCacheStats() {
  return { ...stats };
}
