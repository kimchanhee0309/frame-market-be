import express from "express";
import type { ErrorRequestHandler } from "express";
import cors from "cors";

import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";

import authRouter from "./routes/auth.routes.js";
import frameRouter from "./routes/frame.routes.js";

const app = express();

app.use(
  cors({
    origin: env.frontendOrigin,
    credentials: true,
    exposedHeaders: ["Retry-After"],
  }),
);

app.use(express.json({ limit: "1mb" }));

const handleAuthJsonError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "올바른 JSON 형식으로 요청해주세요.",
      },
    });

    return;
  }

  next(error);
};

app.use("/api/auth", handleAuthJsonError);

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

app.use("/api/auth", authRouter);
app.use("/api/frames", frameRouter);

export default app;
