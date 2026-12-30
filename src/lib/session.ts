import { randomBytes } from "node:crypto";

import type { Request, Response } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";

import { env } from "../config/env.js";

declare module "express-session" {
  interface SessionData {
    userId?: string;
  }
}

const isTest = process.env.NODE_ENV === "test";

const secret = isTest
  ? randomBytes(32).toString("hex")
  : process.env.SESSION_SECRET?.trim();

if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
  throw new Error("SESSION_SECRET는 64자리 16진수 문자열이어야 합니다.");
}

const PgStore = connectPgSimple(session);

const store = new PgStore({
  conObject: {
    connectionString: env.databaseUrl,
    max: 5,
    connectionTimeoutMillis: 3000,
    query_timeout: 3000,
  },

  tableName: "sessions",
  schemaName: "public",
  createTableIfMissing: false,

  disableTouch: true,
  pruneSessionInterval: isTest ? false : 900,

  errorLog: () => {
    console.error("세션 저장소 오류가 발생했습니다.");
  },
});

const sessionCookieName = "fm.sid";

const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api",
} as const;

export const sessionMiddleware = session({
  name: sessionCookieName,

  secret,
  store,

  resave: false,
  saveUninitialized: false,
  rolling: false,

  cookie: {
    ...sessionCookieOptions,
    maxAge: 8 * 60 * 60 * 1000,
  },
});

export async function startUserSession(
  req: Request,
  userId: string,
): Promise<void> {
  try {
    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    req.session.userId = userId;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  } catch (error) {
    req.session?.destroy((destroyError) => {
      if (destroyError) {
        console.error("실패한 세션 정리 중 오류가 발생했습니다.");
      }
    });

    throw error;
  }
}

export async function closeSessionStore(): Promise<void> {
  return store.close();
}

export async function endUserSession(
  req: Request,
  res: Response,
): Promise<void> {
  if (req.session.userId) {
    await new Promise<void>((resolve, reject) => {
      req.session.destroy((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }

  res.clearCookie(sessionCookieName, sessionCookieOptions);
}
