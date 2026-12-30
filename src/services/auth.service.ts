import { Prisma } from "../generated/prisma/client.js";

import { hashPassword, verifyPassword } from "../lib/password.js";
import { prisma } from "../lib/prisma.js";

import type { LoginInput, SignupInput } from "../schemas/auth.schema.js";

const authUserSelect = {
  id: true,
  email: true,
  displayName: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export async function signupUser(input: SignupInput) {
  const { email, password, displayName } = input;

  const passwordHash = await hashPassword(password);

  try {
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        displayName,
      },
      select: authUserSelect,
    });

    return {
      success: true,
      user,
    } as const;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingUser = await prisma.user.findUnique({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });

      if (existingUser) {
        return {
          success: false,
          code: "EMAIL_ALREADY_EXISTS",
        } as const;
      }
    }

    throw error;
  }
}

export async function authenticateUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
    select: {
      ...authUserSelect,
      passwordHash: true,
    },
  });

  if (!user?.passwordHash) {
    await hashPassword(input.password);

    return null;
  }

  const { passwordHash, ...profile } = user;

  const valid = await verifyPassword(passwordHash, input.password);

  return valid ? profile : null;
}

export function findAuthUser(userId: string) {
  return prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: authUserSelect,
  });
}
