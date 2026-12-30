import { resolve } from "node:path";
import { config } from "dotenv";

const result = config({
  path: resolve(process.cwd(), ".env.perf"),
  override: true,
  quiet: true,
});

if (result.error) {
  throw new Error(".env.perf 파일을 읽을 수 없습니다.");
}

const values = result.parsed;

if (
  values?.NODE_ENV !== "production" ||
  values.PORT !== "4100" ||
  !values.DATABASE_URL
) {
  throw new Error(".env.perf의 NODE_ENV, PORT, DATABASE_URL을 확인해주세요.");
}

const database = new URL(values.DATABASE_URL);

const isPerformanceDatabase =
  ["postgresql:", "postgres:"].includes(database.protocol) &&
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
  database.port === "35432" &&
  database.pathname === "/frame_market_perf" &&
  database.username === "frame_market_perf";

if (!isPerformanceDatabase) {
  throw new Error(
    "성능 측정은 로컬 35432 포트의 frame_market_perf DB만 허용합니다.",
  );
}

if (
  !["true", "false"].includes(values.CACHE_ENABLED ?? "") ||
  values.CACHE_KEY_PREFIX !== "frame-market:perf:v1" ||
  !values.REDIS_URL
) {
  throw new Error("성능 측정용 캐시 설정을 확인해주세요.");
}

const redisConnection = new URL(values.REDIS_URL);

if (
  redisConnection.protocol !== "redis:" ||
  !["127.0.0.1", "localhost"].includes(redisConnection.hostname) ||
  redisConnection.port !== "36379" ||
  !["", "/0"].includes(redisConnection.pathname)
) {
  throw new Error("성능 측정은 로컬 36379 포트의 Redis만 허용합니다.");
}

if (
  values.AUTH_REDIS_URL !== "redis://127.0.0.1:36380" ||
  !values.AUTH_RATE_LIMIT_SECRET
) {
  throw new Error("성능 측정용 인증 Redis 환경 변수를 확인해주세요.");
}
