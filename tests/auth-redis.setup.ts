import { afterAll, beforeAll, beforeEach } from "@jest/globals";

import {
  authPrefix,
  authRedis,
  closeAuthRedis,
} from "../src/lib/auth-redis.js";

if (
  process.env.NODE_ENV !== "test" ||
  !authPrefix.startsWith("frame-market:test-auth:")
) {
  throw new Error("테스트용 Redis 설정을 확인해주세요.");
}

export async function authKeys() {
  const keys: string[] = [];

  for await (const batch of authRedis.scanIterator({
    MATCH: `${authPrefix}:*`,
  })) {
    keys.push(...batch);
  }

  return keys;
}

async function resetLimits() {
  const keys = await authKeys();

  if (keys.length) {
    await authRedis.del(keys);
  }
}

beforeAll(async () => {
  await authRedis.connect();
});

beforeEach(resetLimits);

afterAll(async () => {
  try {
    if (authRedis.isReady) {
      await resetLimits();
    }
  } finally {
    closeAuthRedis();
  }
});
