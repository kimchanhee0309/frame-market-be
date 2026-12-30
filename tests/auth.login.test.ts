import "./auth-redis.setup.js";
import { authRedis, closeAuthRedis } from "../src/lib/auth-redis.js";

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

function logout(cookie?: string) {
  const req = request(app)
    .post("/api/auth/logout")
    .set("Origin", env.frontendOrigin);

  return cookie ? req.set("Cookie", cookie) : req;
}

function me(cookie: string) {
  return request(app).get("/api/auth/me").set("Cookie", cookie);
}

test("로그아웃 시 DB 세션을 삭제하고 쿠키를 만료시킨다", async () => {
  const cookie = cookieOf(await login().expect(200));

  const response = await logout(cookie).expect(204);

  const cleared = String(response.headers["set-cookie"] ?? "");

  expect(cleared).toMatch(/^fm\.sid=;/);
  expect(cleared).toContain("Path=/api");

  const expires = cleared.match(/Expires=([^;]+)/i)?.[1];

  expect(Date.parse(expires ?? "")).toBeLessThan(Date.now());

  const rows = await prisma.$queryRaw`
    SELECT 1
    FROM "sessions"
    WHERE sess->>'userId' = ${userId}
  `;

  expect(rows).toEqual([]);

  const denied = await me(cookie).expect(401);

  expect(denied.body.error.code).toBe("UNAUTHENTICATED");
});

test("로그아웃을 반복 요청해도 204를 반환한다", async () => {
  const cookie = cookieOf(await login().expect(200));

  await logout(cookie).expect(204);

  await logout(cookie).expect(204);

  await logout().expect(204);
});

test("로그아웃은 현재 접속한 세션만 폐기한다", async () => {
  const firstCookie = cookieOf(await login().expect(200));

  const secondCookie = cookieOf(await login().expect(200));

  await logout(firstCookie).expect(204);

  await me(firstCookie).expect(401);

  const response = await me(secondCookie).expect(200);

  expect(response.body.user.id).toBe(userId);
});

test.each([undefined, "https://untrusted.example"])(
  "Origin이 없거나 허용되지 않으면 로그아웃을 거부한다 - %#",
  async (origin) => {
    const cookie = cookieOf(await login().expect(200));

    const req = request(app).post("/api/auth/logout").set("Cookie", cookie);

    if (origin) {
      req.set("Origin", origin);
    }

    const response = await req.expect(403);

    expect(response.body.error.code).toBe("INVALID_ORIGIN");

    await me(cookie).expect(200);
  },
);

test("만료된 세션으로 내 정보를 조회할 수 없다", async () => {
  const cookie = cookieOf(await login().expect(200));

  const changed = await prisma.$executeRaw`
    UPDATE "sessions"
    SET expire = CURRENT_TIMESTAMP - INTERVAL '1 minute'
    WHERE sess->>'userId' = ${userId}
  `;

  expect(changed).toBe(1);

  await me(cookie).expect(401);
});

test("삭제된 사용자의 기존 세션을 거부하고 정리한다", async () => {
  const tempEmail = `${randomUUID()}@example.com`;

  const signupResponse = await request(app)
    .post("/api/auth/signup")
    .send({
      email: tempEmail,
      password,
      displayName: "탈퇴테스트",
    })
    .expect(201);

  const id: string = signupResponse.body.user.id;

  try {
    const cookie = cookieOf(
      await login({
        email: tempEmail,
        password,
      }).expect(200),
    );

    await prisma.user.delete({
      where: {
        id,
      },
    });

    await me(cookie).expect(401);

    const rows = await prisma.$queryRaw`
      SELECT 1
      FROM "sessions"
      WHERE sess->>'userId' = ${id}
    `;

    expect(rows).toEqual([]);
  } finally {
    await prisma.$executeRaw`
      DELETE FROM "sessions"
      WHERE sess->>'userId' = ${id}
    `;

    await prisma.user.deleteMany({
      where: {
        id,
      },
    });
  }
});

test("공백과 대소문자가 달라도 같은 이메일의 여섯 번째 로그인을 제한한다", async () => {
  await login().expect(200);

  for (let i = 0; i < 4; i++) {
    await login({
      email,
      password: "wrong-password",
    }).expect(401);
  }

  const blocked = await login({
    email: `  ${email.toUpperCase()}  `,
    password,
  }).expect(429);

  expect(blocked.headers["set-cookie"]).toBeUndefined();

  await login({
    email: seedEmail,
    password,
  }).expect(401);
});

test("로그인 IP 한도를 넘겨도 회원가입과 로그아웃은 별도로 처리한다", async () => {
  for (let i = 0; i < 20; i++) {
    await login({}).expect(400);
  }

  await login().expect(429);

  await request(app).post("/api/auth/signup").send({}).expect(400);

  await logout().expect(204);
});

test("인증 Redis 장애 중에도 기존 세션 조회와 로그아웃이 가능하다", async () => {
  const cookie = cookieOf(await login().expect(200));

  closeAuthRedis();

  try {
    await login().expect(503);

    await request(app).post("/api/auth/signup").send({}).expect(503);

    await me(cookie).expect(200);

    await logout(cookie).expect(204);

    await me(cookie).expect(401);
  } finally {
    await authRedis.connect();
  }
});
