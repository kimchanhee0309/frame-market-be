import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import request from "supertest";

import app from "../src/app.js";
import { FrameStatus } from "../src/generated/prisma/enums.js";
import { prisma } from "../src/lib/prisma.js";

const publishedFrameId = randomUUID();

const hiddenFrames = [
  {
    label: "작성 중",
    id: randomUUID(),
    status: FrameStatus.DRAFT,
  },
  {
    label: "판매 종료",
    id: randomUUID(),
    status: FrameStatus.ARCHIVED,
  },
];

async function clearTestData() {
  await prisma.$transaction([
    prisma.frame.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

describe("GET /api/frames/:id", () => {
  beforeAll(async () => {
    await clearTestData();

    await prisma.user.create({
      data: {
        email: "frame-detail-test@example.com",
        displayName: "상세 테스트 제작자",
        frames: {
          create: [
            {
              id: publishedFrameId,
              title: "공개 프레임",
              description: "상세 조회가 가능한 상품입니다.",
              price: 1000,
              status: FrameStatus.PUBLISHED,
            },
            ...hiddenFrames.map(({ id, status, label }) => ({
              id,
              status,
              title: `${label} 프레임`,
              description: "상세 조회에서 제외되어야 하는 상품입니다.",
              price: 2000,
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

  test("공개 상품의 상세 정보를 반환한다", async () => {
    const response = await request(app)
      .get(`/api/frames/${publishedFrameId}`)
      .expect(200)
      .expect("Content-Type", /json/);

    expect(response.body.item).toMatchObject({
      id: publishedFrameId,
      title: "공개 프레임",
    });
  });

  test.each(hiddenFrames)(
    "$label 상품 상세 조회 시 404를 반환한다",
    async ({ id }) => {
      const response = await request(app)
        .get(`/api/frames/${id}`)
        .expect(404)
        .expect("Content-Type", /json/);

      expect(response.body).toMatchObject({
        error: {
          code: "FRAME_NOT_FOUND",
        },
      });

      expect(response.body).not.toHaveProperty("item");
    },
  );
});
