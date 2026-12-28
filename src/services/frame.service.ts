import type { Prisma } from "../generated/prisma/client.js";
import { FrameStatus } from "../generated/prisma/enums.js";
import { prisma } from "../lib/prisma.js";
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

export async function listPublishedFrames({ page, limit }: ListFramesQuery) {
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
    items: frames.slice(0, limit),
    pagination: {
      page,
      limit,
      hasNext: frames.length > limit,
    },
  };
}

export async function getPublishedFrameById(id: string) {
  return prisma.frame.findFirst({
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
}
