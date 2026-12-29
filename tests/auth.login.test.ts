import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, test } from "@jest/globals";

import request from "supertest";

import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { closeSessionStore } from "../src/lib/session.js";

const email = `${randomUUID()}@example.com`;
const seedEmail = `${randomUUID()}@example.com`;

const password = "my frame market password";

const credentials = {
  email,
  password,
};

let userId: string;

function login(body: object = credentials) {
  return request(app)
    .post("/api/auth/login")
    .set("Origin", env.frontendOrigin)
    .send(body);
}

function cookieOf(response: request.Response) {
  const raw = String(response.headers["set-cookie"] ?? "");

  expect(raw).toMatch(/^fm\.sid=/);
  expect(raw).toContain("HttpOnly");
  expect(raw).toContain("SameSite=Lax");

  return raw.split(";")[0];
}

beforeAll(async () => {
  const response = await request(app)
    .post("/api/auth/signup")
    .send({
      ...credentials,
      displayName: "로그인테스트",
    })
    .expect(201);

  userId = response.body.user.id;

  await prisma.user.create({
    data: {
      email: seedEmail,
      displayName: "기존제작자",
    },
  });
});

afterEach(async () => {
  await prisma.$executeRaw`
    DELETE FROM "sessions"
    WHERE sess->>'userId' = ${userId}
  `;
});

afterAll(async () => {
  try {
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [email, seedEmail],
        },
      },
    });
  } finally {
    await Promise.all([closeSessionStore(), prisma.$disconnect()]);
  }
});

test("로그인 성공 시 세션을 저장하고 내 정보를 조회한다", async () => {
  const response = await login({
    email: `  ${email.toUpperCase()}  `,
    password,
  }).expect(200);

  const cookie = cookieOf(response);

  expect(response.body).toEqual({
    user: {
      id: userId,
      email,
      displayName: "로그인테스트",
      createdAt: expect.any(String),
    },
  });

  const rows = await prisma.$queryRaw<{ sess: unknown }[]>`
    SELECT sess
    FROM "sessions"
    WHERE sess->>'userId' = ${userId}
      AND expire > CURRENT_TIMESTAMP
  `;

  expect(rows).toEqual([
    {
      sess: {
        userId,
        cookie: expect.any(Object),
      },
    },
  ]);

  const me = await request(app)
    .get("/api/auth/me")
    .set("Cookie", cookie)
    .expect(200);

  expect(me.body).toEqual(response.body);
});

test.each([
  {
    email,
    password: "wrong password",
  },
  {
    email: seedEmail,
    password,
  },
  {
    email: `${randomUUID()}@example.com`,
    password,
  },
])("잘못된 인증 정보는 동일한 401 응답을 반환한다 - %#", async (body) => {
  const response = await login(body).expect(401);

  expect(response.body.error.code).toBe("INVALID_CREDENTIALS");

  expect(response.headers["set-cookie"]).toBeUndefined();
});

test("비밀번호 누락 시 400을 반환한다", async () => {
  await login({ email }).expect(400);
});

test("허용되지 않은 Origin의 로그인 요청을 거부한다", async () => {
  await request(app)
    .post("/api/auth/login")
    .set("Origin", "https://invalid.example")
    .send(credentials)
    .expect(403);
});

test("세션 쿠키가 없으면 내 정보 조회에 실패한다", async () => {
  await request(app).get("/api/auth/me").expect(401);
});

test("재로그인 시 기존 세션을 폐기하고 새 세션을 발급한다", async () => {
  const first = await login().expect(200);

  const oldCookie = cookieOf(first);

  const second = await login().set("Cookie", oldCookie).expect(200);

  const newCookie = cookieOf(second);

  expect(newCookie).not.toBe(oldCookie);

  await request(app).get("/api/auth/me").set("Cookie", oldCookie).expect(401);

  await request(app).get("/api/auth/me").set("Cookie", newCookie).expect(200);
});
