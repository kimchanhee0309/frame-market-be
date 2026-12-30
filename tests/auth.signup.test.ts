import { authKeys } from "./auth-redis.setup.js";
import { authRedis } from "../src/lib/auth-redis.js";

import { randomUUID } from "node:crypto";

import { afterAll, afterEach, describe, expect, test } from "@jest/globals";

import request from "supertest";

import app from "../src/app.js";
import { verifyPassword } from "../src/lib/password.js";
import { prisma } from "../src/lib/prisma.js";

const email = `signup-${randomUUID()}@example.com`;

const validInput = {
  email,
  password: "my frame market password",
  displayName: "김찬희",
};

const testUserWhere = {
  email: {
    equals: email,
    mode: "insensitive",
  },
} as const;

function signup(body: object) {
  return request(app).post("/api/auth/signup").send(body);
}

afterEach(async () => {
  await prisma.user.deleteMany({
    where: testUserWhere,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/auth/signup", () => {
  test("회원가입 성공 시 201과 사용자 정보를 반환한다", async () => {
    const response = await signup({
      ...validInput,
      email: `  ${email.toUpperCase()}  `,
      displayName: "  김찬희  ",
    })
      .expect(201)
      .expect("Content-Type", /json/);

    expect(response.body).toEqual({
      user: {
        id: expect.any(String),
        email,
        displayName: "김찬희",
        createdAt: expect.any(String),
      },
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
    });

    expect(user.id).toBe(response.body.user.id);
    expect(user.passwordHash).not.toBeNull();
    expect(user.passwordHash).not.toBe(validInput.password);

    if (!user.passwordHash) {
      throw new Error("비밀번호 해시가 저장되지 않았습니다.");
    }

    expect(await verifyPassword(user.passwordHash, validInput.password)).toBe(
      true,
    );
  });

  test("잘못된 비밀번호는 저장하지 않고 400을 반환한다", async () => {
    const response = await signup({
      ...validInput,
      password: "short",
    }).expect(400);

    expect(response.body.error.code).toBe("INVALID_SIGNUP_INPUT");

    const count = await prisma.user.count({
      where: testUserWhere,
    });

    expect(count).toBe(0);
  });

  test("허용되지 않은 추가 필드를 거부한다", async () => {
    const response = await signup({
      ...validInput,
      role: "ADMIN",
    }).expect(400);

    expect(response.body.error.code).toBe("INVALID_SIGNUP_INPUT");

    const count = await prisma.user.count({
      where: testUserWhere,
    });

    expect(count).toBe(0);
  });

  test("동일 이메일의 재가입을 거부하고 기존 계정을 유지한다", async () => {
    await signup(validInput).expect(201);

    const originalUser = await prisma.user.findUniqueOrThrow({
      where: { email },
    });

    const response = await signup({
      ...validInput,
      email: `  ${email.toUpperCase()}  `,
      password: "another frame market password",
      displayName: "다른사용자",
    }).expect(409);

    expect(response.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

    const currentUser = await prisma.user.findUniqueOrThrow({
      where: { email },
    });

    expect(currentUser.id).toBe(originalUser.id);

    expect(currentUser.displayName).toBe(originalUser.displayName);

    expect(currentUser.passwordHash).toBe(originalUser.passwordHash);

    const count = await prisma.user.count({
      where: testUserWhere,
    });

    expect(count).toBe(1);
  });

  test("비밀번호가 없는 기존 제작자 계정도 덮어쓰지 않는다", async () => {
    const creator = await prisma.user.create({
      data: {
        email,
        displayName: "기존 제작자",
      },
    });

    const response = await signup(validInput).expect(409);

    expect(response.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

    const currentUser = await prisma.user.findUniqueOrThrow({
      where: { email },
    });

    expect(currentUser.id).toBe(creator.id);
    expect(currentUser.displayName).toBe("기존 제작자");
    expect(currentUser.passwordHash).toBeNull();
  });

  test("동일 이메일로 동시에 요청해도 계정은 하나만 생성된다", async () => {
    const responses = await Promise.all([
      signup(validInput),
      signup({
        ...validInput,
        email: email.toUpperCase(),
        displayName: "동시가입사용자",
      }),
    ]);

    const statuses = responses
      .map((response) => response.status)
      .sort((a, b) => a - b);

    expect(statuses).toEqual([201, 409]);

    const failedResponse = responses.find(
      (response) => response.status === 409,
    );

    expect(failedResponse?.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

    const count = await prisma.user.count({
      where: testUserWhere,
    });

    expect(count).toBe(1);
  });

  test("잘못된 JSON 형식에 400을 반환한다", async () => {
    const response = await request(app)
      .post("/api/auth/signup")
      .set("Content-Type", "application/json")
      .send('{"email":')
      .expect(400);

    expect(response.body.error.code).toBe("INVALID_JSON");
  });

  test("회원가입 동시 요청 8개 중 5개만 입력 검증 단계에 도달한다", async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => signup({})),
    );

    expect(responses.filter((r) => r.status === 400)).toHaveLength(5);

    expect(responses.filter((r) => r.status === 429)).toHaveLength(3);
  });

  test("제한 중 재시도해도 만료 시간이 늘어나지 않고 만료 후 다시 허용한다", async () => {
    for (let i = 0; i < 5; i++) {
      await signup({}).expect(400);
    }

    const [key] = await authKeys();

    expect(await authRedis.pTTL(key)).toBeGreaterThan(0);

    await authRedis.pExpire(key, 10_000);

    const blocked = await signup(validInput).expect(429);

    expect(blocked.body.error.code).toBe("AUTH_RATE_LIMITED");

    const seconds = Number(blocked.headers["retry-after"]);

    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(10);

    const ttl = await authRedis.pTTL(key);

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(10_000);

    await authRedis.pExpire(key, 0);

    await signup({}).expect(400);
  });
});
