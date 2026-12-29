import type { Request, Response } from "express";

import { signupBodySchema } from "../schemas/auth.schema.js";
import { signupUser } from "../services/auth.service.js";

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
