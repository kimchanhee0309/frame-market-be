import { Prisma } from "../generated/prisma/client.js";

import { hashPassword } from "../lib/password.js";
import { prisma } from "../lib/prisma.js";

import type { SignupInput } from "../schemas/auth.schema.js";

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
