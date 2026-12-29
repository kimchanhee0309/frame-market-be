import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { closeRedisConnection, startRedisConnection } from "./lib/redis.js";

startRedisConnection();

const server = app.listen(env.port, () => {
  console.log(`Frame Market API: http://localhost:${env.port}`);
});

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  server.close(() => {
    closeRedisConnection();

    void prisma.$disconnect().catch((error) => {
      console.error("DB 연결 종료 실패:", error);
      process.exitCode = 1;
    });
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
