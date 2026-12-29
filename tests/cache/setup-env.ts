import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { config } from "dotenv";

const result = config({
  path: resolve(process.cwd(), ".env.test.cache"),
  override: true,
  quiet: true,
});

if (result.error) {
  throw new Error(".env.test.cache 파일을 읽을 수 없습니다.");
}

const values = result.parsed;

if (
  values?.NODE_ENV !== "test" ||
  values.CACHE_ENABLED !== "true" ||
  values.CACHE_KEY_PREFIX !== "frame-market:test-cache:v1" ||
  !values.DATABASE_URL ||
  !values.REDIS_URL
) {
  throw new Error("캐시 테스트 환경 변수 설정을 확인해주세요.");
}

const database = new URL(values.DATABASE_URL);
const redis = new URL(values.REDIS_URL);

const isTestDatabase =
  ["postgresql:", "postgres:"].includes(database.protocol) &&
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
  database.port === "25432" &&
  database.pathname === "/frame_market_test" &&
  database.username === "frame_market_test";

const isTestRedis =
  redis.protocol === "redis:" &&
  ["127.0.0.1", "localhost"].includes(redis.hostname) &&
  redis.port === "26379" &&
  ["", "/0"].includes(redis.pathname);

if (!isTestDatabase || !isTestRedis) {
  throw new Error(
    "캐시 테스트는 전용 테스트 DB와 26379 포트의 Redis만 허용합니다.",
  );
}

// 테스트 파일마다 독립된 Redis 키 공간을 사용합니다.
process.env.CACHE_KEY_PREFIX = `${values.CACHE_KEY_PREFIX}:${randomUUID()}`;
