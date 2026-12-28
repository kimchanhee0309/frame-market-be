import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals";
import request from "supertest";

import app from "../src/app.js";
import { FrameStatus } from "../src/generated/prisma/enums.js";
import { prisma } from "../src/lib/prisma.js";

const publishedFrameIds = [randomUUID(), randomUUID()];

async function clearTestData() {
  await prisma.$transaction([
    prisma.frame.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

describe("GET /api/frames", () => {
  beforeAll(async () => {
    await clearTestData();

    await prisma.user.create({
      data: {
        email: "frame-list-test@example.com",
        displayName: "목록 테스트 제작자",
        frames: {
          create: [
            {
              id: publishedFrameIds[0],
              title: "공개 프레임 A",
              description: "첫 번째 공개 상품입니다.",
              price: 1000,
              status: FrameStatus.PUBLISHED,
            },
            {
              id: publishedFrameIds[1],
              title: "공개 프레임 B",
              description: "두 번째 공개 상품입니다.",
              price: 1500,
              status: FrameStatus.PUBLISHED,
            },
            {
              title: "작성 중인 프레임",
              description: "목록에 나타나면 안 되는 상품입니다.",
              price: 2000,
              status: FrameStatus.DRAFT,
            },
            {
              title: "판매 종료 프레임",
              description: "목록에 나타나면 안 되는 상품입니다.",
              price: 2500,
              status: FrameStatus.ARCHIVED,
            },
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

  test("공개된 상품만 목록에 반환한다", async () => {
    const response = await request(app)
      .get("/api/frames")
      .expect(200)
      .expect("Content-Type", /json/);

    const returnedIds: string[] = response.body.items.map(
      (item: { id: string }) => item.id,
    );

    expect(returnedIds.sort()).toEqual([...publishedFrameIds].sort());
  });
});
