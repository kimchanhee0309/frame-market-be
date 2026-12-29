import { z } from "zod";

function hasLengthBetween(value: string, min: number, max: number): boolean {
  const length = Array.from(value).length;

  return length >= min && length <= max;
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "이메일은 254자 이하로 입력해주세요.")
  .pipe(z.email("올바른 이메일 형식으로 입력해주세요."));

export const passwordInputSchema = z
  .string()
  .normalize("NFC")
  .refine(
    (value) => !/\p{Cs}/u.test(value),
    "올바른 문자로 비밀번호를 입력해주세요.",
  );

const signupPasswordSchema = passwordInputSchema
  .refine(
    (value) => hasLengthBetween(value, 15, 128),
    "비밀번호는 15자 이상 128자 이하로 입력해주세요.",
  )
  .refine(
    (value) => /\S/u.test(value),
    "공백만으로 비밀번호를 설정할 수 없습니다.",
  );

export const displayNameSchema = z
  .string()
  .trim()
  .normalize("NFC")
  .refine(
    (value) => hasLengthBetween(value, 2, 20),
    "표시명은 2자 이상 20자 이하로 입력해주세요.",
  )
  .refine(
    (value) => !/[\p{Cc}\p{Cs}]/u.test(value),
    "표시명에 사용할 수 없는 문자가 포함되어 있습니다.",
  );

export const signupBodySchema = z.strictObject({
  email: emailSchema,
  password: signupPasswordSchema,
  displayName: displayNameSchema,
});

export type SignupInput = z.infer<typeof signupBodySchema>;

export const loginBodySchema = z.strictObject({
  email: emailSchema,

  password: passwordInputSchema.refine(
    (value) => hasLengthBetween(value, 1, 128),
    "비밀번호를 입력해주세요.",
  ),
});

export type LoginInput = z.infer<typeof loginBodySchema>;
