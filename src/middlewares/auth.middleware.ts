import type { NextFunction, Request, RequestHandler, Response } from "express";

import { env } from "../config/env.js";
import { endUserSession, sessionMiddleware } from "../lib/session.js";
import { findAuthUser } from "../services/auth.service.js";

export type AuthLocals = {
  user: NonNullable<Awaited<ReturnType<typeof findAuthUser>>>;
};

export const requireTrustedOrigin: RequestHandler = (req, res, next) => {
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

async function loadAuthUser(
  req: Request,
  res: Response<unknown, AuthLocals>,
  next: NextFunction,
): Promise<void> {
  res.set("Cache-Control", "no-store");

  const userId = req.session.userId;

  const user = userId ? await findAuthUser(userId) : null;

  if (!user) {
    if (userId) {
      await endUserSession(req, res);
    }

    res.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "로그인이 필요합니다.",
      },
    });

    return;
  }

  res.locals.user = user;

  next();
}

export const requireAuth = [sessionMiddleware, loadAuthUser] as const;
