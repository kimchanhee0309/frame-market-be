import { Router, type ErrorRequestHandler } from "express";

import {
  getMe,
  login,
  logout,
  signup,
} from "../controllers/auth.controller.js";

import { sessionMiddleware } from "../lib/session.js";

import {
  requireAuth,
  requireTrustedOrigin,
} from "../middlewares/auth.middleware.js";

const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

authRouter.post("/signup", signup);

authRouter.post("/login", requireTrustedOrigin, sessionMiddleware, login);

authRouter.post("/logout", requireTrustedOrigin, sessionMiddleware, logout);

authRouter.get("/me", ...requireAuth, getMe);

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
