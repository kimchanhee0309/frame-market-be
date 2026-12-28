import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import request from "supertest";

import app from "../src/app.js";
import { FrameStatus } from "../src/generated/prisma/enums.js";
import { prisma } from "../src/lib/prisma.js";

const frameIds = {
  a: "00000000-0000-4000-8000-000000000005",
  b: "00000000-0000-4000-8000-000000000004",
  c: "00000000-0000-4000-8000-000000000003",
  d: "00000000-0000-4000-8000-000000000002",
  e: "00000000-0000-4000-8000-000000000001",
};

// 저장하는 순서는 예상 조회 순서와 다르게 구성한다.
const publishedFrames = [
  {
    id: frameIds.c,
    title: "프레임 C",
    createdAt: new Date("2026-01-04T00:00:00.000Z"),
  },
  {
    id: frameIds.e,
    title: "프레임 E",
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
  },
  {
    id: frameIds.b,
    title: "프레임 B",
    createdAt: new Date("2026-01-05T00:00:00.000Z"),
  },
  {
    id: frameIds.a,
    title: "프레임 A",
    createdAt: new Date("2026-01-05T00:00:00.000Z"),
  },
  {
    id: frameIds.d,
    title: "프레임 D",
    createdAt: new Date("2026-01-03T00:00:00.000Z"),
  },
];

async function clearTestData() {
  await prisma.$transaction([
    prisma.frame.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

describe("GET /api/frames 페이지네이션", () => {
  beforeAll(async () => {
    await clearTestData();

    await prisma.user.create({
      data: {
        email: "frame-pagination-test@example.com",
        displayName: "페이지네이션 테스트 제작자",
        frames: {
          create: [
            ...publishedFrames.map((frame) => ({
              ...frame,
              description: "페이지네이션 검증용 공개 상품입니다.",
              price: 1000,
              status: FrameStatus.PUBLISHED,
            })),

            // 더 최신인 비공개 상품이 페이지 결과에 영향을 주면 안 된다.
            ...[FrameStatus.DRAFT, FrameStatus.ARCHIVED].map((status) => ({
              title: `비공개 프레임 ${status}`,
              description: "페이지네이션에서 제외할 상품입니다.",
              price: 2000,
              status,
              createdAt: new Date("2026-01-06T00:00:00.000Z"),
            })),
          ],
        },
      },
    });
  });

  afterAll(async () => {
    try {
      await clearTestData();
    } finally {
      await prisma.$disconnect();
    }
  });

  const cases = [
    {
      page: 1,
      limit: 2,
      expectedIds: [frameIds.a, frameIds.b],
      hasNext: true,
    },
    {
      page: 2,
      limit: 2,
      expectedIds: [frameIds.c, frameIds.d],
      hasNext: true,
    },
    {
      page: 3,
      limit: 2,
      expectedIds: [frameIds.e],
      hasNext: false,
    },
    {
      page: 4,
      limit: 2,
      expectedIds: [],
      hasNext: false,
    },
    {
      page: 1,
      limit: 5,
      expectedIds: [frameIds.a, frameIds.b, frameIds.c, frameIds.d, frameIds.e],
      hasNext: false,
    },
    {
      page: 5,
      limit: 1,
      expectedIds: [frameIds.e],
      hasNext: false,
    },
  ];

  test.each(cases)(
    "page=$page, limit=$limit의 상품과 hasNext=$hasNext를 반환한다",
    async ({ page, limit, expectedIds, hasNext }) => {
      const response = await request(app)
        .get("/api/frames")
        .query({ page, limit })
        .expect(200)
        .expect("Content-Type", /json/);

      const returnedIds: string[] = response.body.items.map(
        (item: { id: string }) => item.id,
      );

      expect(returnedIds).toEqual(expectedIds);

      expect(response.body.pagination).toEqual({
        page,
        limit,
        hasNext,
      });
    },
  );
});
