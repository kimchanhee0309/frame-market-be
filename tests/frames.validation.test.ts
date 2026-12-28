import { afterAll, describe, expect, test } from "@jest/globals";
import request from "supertest";

import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("GET /api/frames/:id 입력 검증", () => {
  test.each(["abc", "123", "11111111-1111-4111-8111"])(
    "잘못된 ID '%s'에 400을 반환한다",
    async (id) => {
      const response = await request(app)
        .get(`/api/frames/${id}`)
        .expect(400)
        .expect("Content-Type", /json/);

      expect(response.body).toMatchObject({
        error: {
          code: "INVALID_FRAME_ID",
        },
      });
    },
  );
});

describe("GET /api/frames 쿼리 검증", () => {
  const invalidQueries = [
    { label: "page가 0", query: "page=0" },
    { label: "page가 음수", query: "page=-1" },
    { label: "page가 소수", query: "page=1.5" },
    { label: "page가 문자", query: "page=abc" },
    { label: "page가 상한 초과", query: "page=1001" },
    { label: "page가 빈 값", query: "page=" },
    { label: "page가 반복 지정됨", query: "page=1&page=2" },

    { label: "limit가 0", query: "limit=0" },
    { label: "limit가 상한 초과", query: "limit=51" },
    { label: "limit가 소수", query: "limit=1.5" },
    { label: "limit가 문자", query: "limit=abc" },
    { label: "limit가 빈 값", query: "limit=" },
    { label: "limit가 반복 지정됨", query: "limit=1&limit=2" },
  ];

  test.each(invalidQueries)("$label이면 400을 반환한다", async ({ query }) => {
    const response = await request(app)
      .get(`/api/frames?${query}`)
      .expect(400)
      .expect("Content-Type", /json/);

    expect(response.body).toMatchObject({
      error: {
        code: "INVALID_QUERY",
      },
    });
  });

  test.each([
    { page: 1, limit: 1 },
    { page: 1000, limit: 50 },
  ])(
    "허용 경계값 page=$page, limit=$limit는 정상 처리한다",
    async ({ page, limit }) => {
      const response = await request(app)
        .get("/api/frames")
        .query({ page, limit })
        .expect(200)
        .expect("Content-Type", /json/);

      expect(response.body.pagination).toMatchObject({
        page,
        limit,
      });
    },
  );
});
