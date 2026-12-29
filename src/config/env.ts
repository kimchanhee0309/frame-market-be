import "dotenv/config";

const port = Number(process.env.PORT ?? "4000");

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT는 1~65535 사이의 정수여야 합니다.");
}

const databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  throw new Error("DATABASE_URL 환경 변수가 필요합니다.");
}

const cacheFlag = process.env.CACHE_ENABLED ?? "false";

if (!["true", "false"].includes(cacheFlag)) {
  throw new Error("CACHE_ENABLED는 true 또는 false여야 합니다.");
}

const cacheEnabled = cacheFlag === "true";
const redisUrl = process.env.REDIS_URL?.trim();

if (cacheEnabled && !redisUrl) {
  throw new Error("캐시 사용 시 REDIS_URL이 필요합니다.");
}

const cacheTtlSeconds = Number(process.env.CACHE_TTL_SECONDS ?? "60");

if (
  !Number.isInteger(cacheTtlSeconds) ||
  cacheTtlSeconds < 1 ||
  cacheTtlSeconds > 3600
) {
  throw new Error("CACHE_TTL_SECONDS는 1~3600 사이의 정수여야 합니다.");
}

const cacheKeyPrefix = (
  process.env.CACHE_KEY_PREFIX ?? "frame-market:dev:v1"
).trim();

if (!cacheKeyPrefix) {
  throw new Error("CACHE_KEY_PREFIX가 필요합니다.");
}

export const env = {
  port,
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000",
  databaseUrl,
  cacheEnabled,
  redisUrl,
  cacheTtlSeconds,
  cacheKeyPrefix,
};
