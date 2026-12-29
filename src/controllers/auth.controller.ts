import type { Request, Response } from "express";

import { startUserSession } from "../lib/session.js";

import { loginBodySchema, signupBodySchema } from "../schemas/auth.schema.js";
import {
  authenticateUser,
  findAuthUser,
  signupUser,
} from "../services/auth.service.js";

export async function signup(req: Request, res: Response): Promise<void> {
  const parsed = signupBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_SIGNUP_INPUT",
        message: "회원가입 입력 정보를 확인해주세요.",
      },
    });

    return;
  }

  try {
    const result = await signupUser(parsed.data);

    if (!result.success) {
      res.status(409).json({
        error: {
          code: result.code,
          message: "이미 사용 중인 이메일입니다.",
        },
      });

      return;
    }

    res.status(201).json({
      user: result.user,
    });
  } catch (error) {
    console.error("회원가입 처리 실패", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "회원가입 처리 중 오류가 발생했습니다.",
      },
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginBodySchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_LOGIN_INPUT",
        message: "로그인 입력 정보를 확인해주세요.",
      },
    });

    return;
  }

  const user = await authenticateUser(parsed.data);

  if (!user) {
    res.status(401).json({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "이메일 또는 비밀번호가 올바르지 않습니다.",
      },
    });

    return;
  }

  await startUserSession(req, user.id);

  res.status(200).json({
    user,
  });
}

export async function getMe(req: Request, res: Response): Promise<void> {
  const userId = req.session.userId;

  const user = userId ? await findAuthUser(userId) : null;

  if (!user) {
    res.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "로그인이 필요합니다.",
      },
    });

    return;
  }

  res.status(200).json({
    user,
  });
}
