import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "redis";
import { env } from "../config/env.js";

const isTest = process.env.NODE_ENV === "test";

const url = isTest
  ? "redis://127.0.0.1:26380"
  : process.env.AUTH_REDIS_URL?.trim();

if (!url || url === env.redisUrl) {
  throw new Error("인증 전용 AUTH_REDIS_URL을 확인해주세요.");
}

const secret = isTest
  ? randomBytes(32).toString("hex")
  : process.env.AUTH_RATE_LIMIT_SECRET?.trim();

if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
  throw new Error("AUTH_RATE_LIMIT_SECRET은 64자리 16진수여야 합니다.");
}

export const authLimitSecret = Buffer.from(secret, "hex");

export const authPrefix = isTest
  ? `frame-market:test-auth:${randomUUID()}`
  : "frame-market:auth:v1";

export const authRedis = createClient({
  url,

  disableOfflineQueue: true,
  commandsQueueMaxLength: 500,
  pingInterval: 500,

  socket: {
    connectTimeout: 1000,
    socketTimeout: 2000,

    reconnectStrategy: isTest ? false : (n) => Math.min(200 * (n + 1), 3000),
  },

  commandOptions: {
    timeout: 500,
  },
});

authRedis.on("error", () => {
  console.warn("인증 Redis 연결 오류");
});

export function startAuthRedis() {
  if (authRedis.isOpen) return;

  void authRedis.connect().catch(() => {
    console.error("인증 Redis 연결 실패");
  });
}

export function closeAuthRedis() {
  if (authRedis.isOpen) {
    authRedis.destroy();
  }
}
