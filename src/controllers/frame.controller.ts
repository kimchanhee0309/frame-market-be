import type { Request, Response } from "express";

import {
  frameIdSchema,
  listFramesQuerySchema,
} from "../schemas/frame.schema.js";
import {
  getPublishedFrameById,
  listPublishedFrames,
} from "../services/frame.service.js";

export async function listFrames(req: Request, res: Response): Promise<void> {
  const parsed = listFramesQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_QUERY",
        message: "page는 1~1000, limit는 1~50 사이의 정수여야 합니다.",
      },
    });
    return;
  }

  try {
    const result = await listPublishedFrames(parsed.data);

    res.status(200).json(result);
  } catch (error) {
    console.error("프레임 목록 조회 실패:", error);

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "프레임 목록을 불러오지 못했습니다.",
      },
    });
  }
}

export async function getFrameDetail(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = frameIdSchema.safeParse(req.params.id);

  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "INVALID_FRAME_ID",
        message: "올바른 프레임 ID가 아닙니다.",
      },
    });
    return;
  }

  try {
    const frame = await getPublishedFrameById(parsed.data);

    if (!frame) {
      res.status(404).json({
        error: {
          code: "FRAME_NOT_FOUND",
          message: "프레임을 찾을 수 없습니다.",
        },
      });
      return;
    }

    res.status(200).json({
      item: frame,
    });
  } catch (error) {
    console.error("프레임 상세 조회 실패:", error);

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "프레임 정보를 불러오지 못했습니다.",
      },
    });
  }
}
