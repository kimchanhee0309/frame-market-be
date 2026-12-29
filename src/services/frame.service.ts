import type { Prisma } from "../generated/prisma/client.js";
import { FrameStatus } from "../generated/prisma/enums.js";
import { getOrLoadJson } from "../lib/cache.js";
import { prisma } from "../lib/prisma.js";
import {
  frameDetailSchema,
  frameListResponseSchema,
} from "../schemas/frame-response.schema.js";
import type { ListFramesQuery } from "../schemas/frame.schema.js";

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

const nullableFrameDetailSchema = frameDetailSchema.nullable();

export async function listPublishedFrames({ page, limit }: ListFramesQuery) {
  return getOrLoadJson({
    scope: "frames",
    key: `list:${page}:${limit}`,
    schema: frameListResponseSchema,
    load: async () => {
      const frames = await prisma.frame.findMany({
        where: {
          status: FrameStatus.PUBLISHED,
        },
        select: frameSummarySelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });

      return {
        items: frames.slice(0, limit).map((frame) => ({
          ...frame,
          createdAt: frame.createdAt.toISOString(),
        })),
        pagination: {
          page,
          limit,
          hasNext: frames.length > limit,
        },
      };
    },
  });
}

export async function getPublishedFrameById(id: string) {
  return getOrLoadJson({
    scope: "frames",
    key: `detail:${id}`,
    schema: nullableFrameDetailSchema,
    shouldCache: (frame) => frame !== null,
    load: async () => {
      const frame = await prisma.frame.findFirst({
        where: {
          id,
          status: FrameStatus.PUBLISHED,
        },
        select: {
          ...frameSummarySelect,
          description: true,
          layout: true,
        },
      });

      if (!frame) return null;

      return {
        ...frame,
        createdAt: frame.createdAt.toISOString(),
      };
    },
  });
}
