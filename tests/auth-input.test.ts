import { describe, expect, test } from "@jest/globals";

import {
  passwordInputSchema,
  signupBodySchema,
} from "../src/schemas/auth.schema.js";

import { hashPassword, verifyPassword } from "../src/lib/password.js";

const validInput = {
  email: "chanhee@example.com",
  password: "my frame market password",
  displayName: "김찬희",
};

describe("회원가입 입력 검증", () => {
  test("이메일과 표시명을 정규화한다", () => {
    const result = signupBodySchema.parse({
      ...validInput,
      email: "  ChanHee@Example.COM  ",
      displayName: "  김찬희  ",
    });

    expect(result.email).toBe("chanhee@example.com");
    expect(result.displayName).toBe("김찬희");
  });

  test("비밀번호의 앞뒤 공백을 유지한다", () => {
    const password = "  my frame market password  ";

    const result = signupBodySchema.parse({
      ...validInput,
      password,
    });

    expect(result.password).toBe(password);
  });

  test.each([
    {
      label: "잘못된 이메일 형식",
      input: { email: "invalid-email" },
    },
    {
      label: "15자 미만 비밀번호",
      input: { password: "a".repeat(14) },
    },
    {
      label: "128자 초과 비밀번호",
      input: { password: "a".repeat(129) },
    },
    {
      label: "공백만 있는 비밀번호",
      input: { password: " ".repeat(20) },
    },
    {
      label: "2자 미만 표시명",
      input: { displayName: "김" },
    },
    {
      label: "20자 초과 표시명",
      input: { displayName: "가".repeat(21) },
    },
    {
      label: "공백만 있는 표시명",
      input: { displayName: "     " },
    },
    {
      label: "허용되지 않은 추가 필드",
      input: { role: "ADMIN" },
    },
    {
      label: "문자열이 아닌 비밀번호",
      input: { password: 123456789 },
    },
  ])("$label 입력을 거부한다", ({ input }) => {
    const result = signupBodySchema.safeParse({
      ...validInput,
      ...input,
    });

    expect(result.success).toBe(false);
  });

  test.each([
    {
      password: "a".repeat(15),
      displayName: "가나",
    },
    {
      password: "a".repeat(128),
      displayName: "가".repeat(20),
    },
  ])("허용된 최소·최대 길이를 통과한다", (input) => {
    const result = signupBodySchema.safeParse({
      ...validInput,
      ...input,
    });

    expect(result.success).toBe(true);
  });

  test("비밀번호를 NFC 형식으로 정규화한다", () => {
    const password = "프레임 마켓 비밀번호 테스트입니다";

    const result = passwordInputSchema.parse(password.normalize("NFD"));

    expect(result).toBe(password.normalize("NFC"));
  });
});

describe("비밀번호 해시 및 검증", () => {
  test("Argon2id 형식으로 비밀번호를 해시한다", async () => {
    const hash = await hashPassword(validInput.password);

    expect(hash).not.toBe(validInput.password);
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  test("같은 비밀번호도 서로 다른 해시를 생성한다", async () => {
    const first = await hashPassword(validInput.password);
    const second = await hashPassword(validInput.password);

    expect(first).not.toBe(second);

    expect(await verifyPassword(first, validInput.password)).toBe(true);

    expect(await verifyPassword(second, validInput.password)).toBe(true);
  });

  test("잘못된 비밀번호는 검증에 실패한다", async () => {
    const hash = await hashPassword(validInput.password);

    const result = await verifyPassword(hash, "another incorrect password");

    expect(result).toBe(false);
  });

  test("공백이 다른 비밀번호는 검증에 실패한다", async () => {
    const password = " my frame market password ";
    const hash = await hashPassword(password);

    expect(await verifyPassword(hash, password)).toBe(true);

    expect(await verifyPassword(hash, password.trim())).toBe(false);
  });
});
