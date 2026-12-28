import { Router } from "express";
import { z } from "zod";

import type { Prisma } from "../generated/prisma/client.js";
import { FrameStatus } from "../generated/prisma/enums.js";
import { prisma } from "../lib/prisma.js";

const frameRouter = Router();

const listFramesQuerySchema = z.object({
  page: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(1000))
    .default(1),

  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(50))
    .default(12),
});

const frameIdSchema = z.uuid();

const frameSummarySelect = {
  id: true,
  title: true,
  price: true,
  previewImageUrl: true,
  backgroundColor: true,
  createdAt: true,
  creator: {
    select: {
      id: true,
      displayName: true,
    },
  },
} satisfies Prisma.FrameSelect;

frameRouter.get("/", async (req, res) => {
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

  const { page, limit } = parsed.data;

  try {
    const frames = await prisma.frame.findMany({
      where: {
        status: FrameStatus.PUBLISHED,
      },
      select: frameSummarySelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit + 1,
    });

    res.status(200).json({
      items: frames.slice(0, limit),
      pagination: {
        page,
        limit,
        hasNext: frames.length > limit,
      },
    });
  } catch (error) {
    console.error("프레임 목록 조회 실패:", error);

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "프레임 목록을 불러오지 못했습니다.",
      },
    });
  }
});

frameRouter.get("/:id", async (req, res) => {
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
    const frame = await prisma.frame.findFirst({
      where: {
        id: parsed.data,
        status: FrameStatus.PUBLISHED,
      },
      select: {
        ...frameSummarySelect,
        description: true,
        layout: true,
      },
    });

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
});

export default frameRouter;
