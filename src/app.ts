import express from "express";
import cors from "cors";

import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

import frameRouter from "./routes/frame.routes.js";

const app = express();

app.use(
  cors({
    origin: env.frontendOrigin,
  }),
);

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

app.get("/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    console.error("DB 연결 확인 실패:", error);

    res.status(503).json({
      status: "error",
      database: "unavailable",
    });
  }
});

app.use("/api/frames", frameRouter);

export default app;
