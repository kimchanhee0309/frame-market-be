import app from "./app.js";

import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

import { closeRedisConnection, startRedisConnection } from "./lib/redis.js";

import { closeAuthRedis, startAuthRedis } from "./lib/auth-redis.js";

import { closeSessionStore } from "./lib/session.js";

startRedisConnection();
startAuthRedis();

const server = app.listen(env.port, () => {
  console.log(`Frame Market API: http://localhost:${env.port}`);
});

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  server.close(() => {
    closeRedisConnection();
    closeAuthRedis();

    void Promise.all([closeSessionStore(), prisma.$disconnect()]).catch(() => {
      console.error("DB 및 세션 저장소 연결 종료 실패");

      process.exitCode = 1;
    });
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
