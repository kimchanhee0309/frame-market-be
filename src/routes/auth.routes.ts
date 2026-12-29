import { Router, type ErrorRequestHandler, type RequestHandler } from "express";

import { env } from "../config/env.js";

import { getMe, login, signup } from "../controllers/auth.controller.js";

import { sessionMiddleware } from "../lib/session.js";

const authRouter = Router();

const requireLoginOrigin: RequestHandler = (req, res, next) => {
  if (req.get("Origin") !== env.frontendOrigin) {
    res.status(403).json({
      error: {
        code: "INVALID_ORIGIN",
        message: "허용되지 않은 요청 출처입니다.",
      },
    });

    return;
  }

  if (process.env.NODE_ENV === "production" && !req.secure) {
    res.status(403).json({
      error: {
        code: "HTTPS_REQUIRED",
        message: "HTTPS 연결이 필요합니다.",
      },
    });

    return;
  }

  next();
};

authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

authRouter.post("/signup", signup);
authRouter.post("/login", requireLoginOrigin, sessionMiddleware, login);
authRouter.get("/me", sessionMiddleware, getMe);

const handleAuthError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  console.error("인증 처리 실패", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "인증 처리 중 오류가 발생했습니다.",
    },
  });
};

authRouter.use(handleAuthError);

export default authRouter;
