import type { User } from "@prisma/client";
import { prisma } from "../db";
import { hashPassword, verifyPassword } from "../lib/crypto";

/** Load a user by email (the only login identifier). */
export function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

/** Check a plaintext password against the stored hash (false when unset). */
export async function verifyUserPassword(user: User, password: string): Promise<boolean> {
  if (!user.passwordHash) {
    return false;
  }
  return verifyPassword(password, user.passwordHash);
}

/**
 * Set a new password hash and drop the user's sessions.
 * Pass `keepSessionId` to stay logged in on the current device.
 */
export async function setUserPassword(
  userId: string,
  password: string,
  keepSessionId?: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  await prisma.session.deleteMany({
    where: { userId, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
  });
}
