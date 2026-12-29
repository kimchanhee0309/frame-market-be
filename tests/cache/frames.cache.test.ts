import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from "@jest/globals";
import request from "supertest";

import app from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { FrameStatus } from "../../src/generated/prisma/enums.js";
import { getCacheStats, invalidateCacheScope } from "../../src/lib/cache.js";
import { prisma } from "../../src/lib/prisma.js";
import { closeRedisConnection, redisClient } from "../../src/lib/redis.js";

function requireRedisClient() {
  if (!redisClient) {
    throw new Error("캐시 테스트는 CACHE_ENABLED=true로 실행해야 합니다.");
  }

  return redisClient;
}

const client = requireRedisClient();

const ids = {
  a: randomUUID(),
  b: randomUUID(),
  draft: randomUUID(),
  archived: randomUUID(),
  missing: randomUUID(),
};

type CacheStats = ReturnType<typeof getCacheStats>;

function statsSince(before: CacheStats) {
  const after = getCacheStats();

  return {
    hits: after.hits - before.hits,
    misses: after.misses - before.misses,
    bypasses: after.bypasses - before.bypasses,
    readErrors: after.readErrors - before.readErrors,
    invalidEntries: after.invalidEntries - before.invalidEntries,
    dbLoads: after.dbLoads - before.dbLoads,
  };
}

async function connectTestRedis(): Promise<void> {
  if (client.isReady) return;

  if (client.isOpen) {
    client.destroy();
  }

  const timer = setTimeout(() => {
    if (!client.isReady && client.isOpen) {
      client.destroy();
    }
  }, 2000);

  try {
    await client.connect();
  } finally {
    clearTimeout(timer);
  }
}

async function clearDatabase() {
  await prisma.$transaction([
    prisma.frame.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

async function clearRedisNamespace() {
  for await (const keys of client.scanIterator({
    MATCH: `${env.cacheKeyPrefix}:*`,
    COUNT: 100,
  })) {
    if (keys.length > 0) {
      await client.del(keys);
    }
  }
}

async function entryKey(suffix: string): Promise<string> {
  const version = await client.get(`${env.cacheKeyPrefix}:frames:version`);

  if (version === null) {
    throw new Error("테스트 캐시 버전 키가 없습니다.");
  }

  return `${env.cacheKeyPrefix}:frames:${version}:${suffix}`;
}

function list(page = 1, limit = 12) {
  return request(app).get("/api/frames").query({ page, limit }).expect(200);
}

function detail(id: string) {
  return request(app).get(`/api/frames/${id}`);
}

describe("캐시 활성화 상품 API", () => {
  beforeEach(async () => {
    await connectTestRedis();
    await clearDatabase();
    await clearRedisNamespace();

    await prisma.user.create({
      data: {
        email: "cache-test@example.com",
        displayName: "캐시 테스트 제작자",
        frames: {
          create: [
            {
              id: ids.a,
              title: "공개 상품 A",
              description: "공개 상품 A 설명",
              price: 1000,
              status: FrameStatus.PUBLISHED,
              createdAt: new Date("2026-01-02T00:00:00.000Z"),
            },
            {
              id: ids.b,
              title: "공개 상품 B",
              description: "공개 상품 B 설명",
              price: 1500,
              status: FrameStatus.PUBLISHED,
              createdAt: new Date("2026-01-01T00:00:00.000Z"),
            },
            {
              id: ids.draft,
              title: "작성 중 상품",
              description: "작성 중 상품 설명",
              price: 2000,
              status: FrameStatus.DRAFT,
            },
            {
              id: ids.archived,
              title: "판매 종료 상품",
              description: "판매 종료 상품 설명",
              price: 2000,
              status: FrameStatus.ARCHIVED,
            },
          ],
        },
      },
    });
  });

  afterEach(async () => {
    await clearDatabase();

    if (client.isReady) {
      await clearRedisNamespace();
    }
  });

  afterAll(async () => {
    try {
      if (client.isReady) {
        await clearRedisNamespace();
      }
    } finally {
      closeRedisConnection();
      await prisma.$disconnect();
    }
  });

  test.each([
    {
      label: "목록",
      path: "/api/frames?page=1&limit=12",
    },
    {
      label: "상세",
      path: `/api/frames/${ids.a}`,
    },
  ])("$label 반복 조회는 캐시를 사용한다", async ({ path }) => {
    const before = getCacheStats();

    const first = await request(app).get(path).expect(200);
    const second = await request(app).get(path).expect(200);

    expect(second.body).toEqual(first.body);

    expect(statsSince(before)).toMatchObject({
      misses: 1,
      hits: 1,
      dbLoads: 1,
      bypasses: 0,
      readErrors: 0,
    });
  });

  test("page와 limit별로 목록 캐시를 구분한다", async () => {
    const before = getCacheStats();

    const cases = [
      { page: 1, limit: 1, expectedIds: [ids.a] },
      { page: 2, limit: 1, expectedIds: [ids.b] },
      { page: 1, limit: 2, expectedIds: [ids.a, ids.b] },
    ];

    for (let round = 0; round < 2; round += 1) {
      for (const item of cases) {
        const response = await list(item.page, item.limit);

        expect(
          response.body.items.map((frame: { id: string }) => frame.id),
        ).toEqual(item.expectedIds);
      }
    }

    expect(statsSince(before)).toMatchObject({
      misses: 3,
      hits: 3,
      dbLoads: 3,
    });
  });

  test("캐시 데이터에 설정한 TTL을 부여한다", async () => {
    await list();

    const ttl = await client.ttl(await entryKey("list:1:12"));

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(env.cacheTtlSeconds);
    expect(ttl).toBeGreaterThanOrEqual(env.cacheTtlSeconds - 2);
  });

  test.each([
    { label: "작성 중", id: ids.draft },
    { label: "판매 종료", id: ids.archived },
    { label: "존재하지 않는", id: ids.missing },
  ])("$label 상품의 404 결과는 캐시하지 않는다", async ({ id }) => {
    // 공개 상품 캐시와 다른 ID의 요청이 섞이지 않는지도 확인합니다.
    await detail(ids.a).expect(200);

    const before = getCacheStats();

    await detail(id).expect(404);
    await detail(id).expect(404);

    expect(statsSince(before)).toMatchObject({
      hits: 0,
      misses: 2,
      dbLoads: 2,
    });

    expect(await client.get(await entryKey(`detail:${id}`))).toBeNull();
  });

  test.each([
    {
      label: "깨진 JSON",
      raw: "{",
    },
    {
      label: "스키마에 맞지 않는 JSON",
      raw: JSON.stringify({ items: "wrong" }),
    },
  ])("$label 캐시를 DB 결과로 복구한다", async ({ raw }) => {
    const initial = await list();
    const key = await entryKey("list:1:12");

    await client.set(key, raw, {
      expiration: {
        type: "EX",
        value: env.cacheTtlSeconds,
      },
    });

    const before = getCacheStats();

    const recovered = await list();
    const cached = await list();

    expect(recovered.body).toEqual(initial.body);
    expect(cached.body).toEqual(initial.body);

    expect(statsSince(before)).toMatchObject({
      invalidEntries: 1,
      dbLoads: 1,
      hits: 1,
    });
  });

  test("상품 변경 후 무효화하면 목록과 상세에 반영한다", async () => {
    await list(1, 1);
    await list(1, 2);
    await detail(ids.a).expect(200);

    await prisma.$transaction([
      prisma.frame.update({
        where: { id: ids.a },
        data: { status: FrameStatus.DRAFT },
      }),
      prisma.frame.update({
        where: { id: ids.b },
        data: { price: 1800 },
      }),
    ]);

    const before = getCacheStats();

    expect(await invalidateCacheScope("frames")).toBe(true);

    await detail(ids.a).expect(404);

    const firstPage = await list(1, 1);
    const largerPage = await list(1, 2);

    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.items[0]).toMatchObject({
      id: ids.b,
      price: 1800,
    });
    expect(firstPage.body.pagination.hasNext).toBe(false);

    expect(largerPage.body.items).toHaveLength(1);
    expect(largerPage.body.items[0]).toMatchObject({
      id: ids.b,
      price: 1800,
    });

    expect(statsSince(before)).toMatchObject({
      hits: 0,
      dbLoads: 3,
    });
  });

  test("Redis 클라이언트 연결이 닫혀도 DB로 조회한다", async () => {
    await detail(ids.a).expect(200);

    closeRedisConnection();

    try {
      await prisma.frame.update({
        where: { id: ids.a },
        data: { price: 2500 },
      });

      const before = getCacheStats();
      const response = await detail(ids.a).expect(200);

      expect(response.body.item.price).toBe(2500);

      expect(statsSince(before)).toMatchObject({
        bypasses: 1,
        dbLoads: 1,
        hits: 0,
      });
    } finally {
      await connectTestRedis();
    }
  });

  test("Redis 읽기 명령이 실패해도 DB로 조회한다", async () => {
    // GET이 WRONGTYPE 오류를 반환하도록 실제 Redis 값을 준비합니다.
    await client.lPush(`${env.cacheKeyPrefix}:frames:version`, "wrong-type");

    const before = getCacheStats();
    const response = await list();

    expect(
      response.body.items.map((frame: { id: string }) => frame.id),
    ).toEqual([ids.a, ids.b]);

    expect(statsSince(before)).toMatchObject({
      readErrors: 1,
      dbLoads: 1,
      hits: 0,
    });
  });
});
