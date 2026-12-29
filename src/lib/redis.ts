import { createClient } from "redis";
import { env } from "../config/env.js";

export const redisClient = env.cacheEnabled
  ? createClient({
      url: env.redisUrl,
      disableOfflineQueue: true,
      pingInterval: 250,
      socket: {
        connectTimeout: 500,
        socketTimeout: 1000,
        reconnectStrategy: (retries) => Math.min(100 * (retries + 1), 1000),
      },
      commandOptions: {
        timeout: 200,
      },
    })
  : null;

redisClient?.on("ready", () => {
  console.log("Redis 준비 완료");
});

redisClient?.on("error", () => {
  console.warn("Redis 연결 오류: 캐시를 우회합니다.");
});

export function startRedisConnection(): void {
  if (!redisClient || redisClient.isOpen) return;

  void redisClient.connect().catch(() => {});
}

export function closeRedisConnection(): void {
  if (redisClient?.isOpen) {
    redisClient.destroy();
  }
}
