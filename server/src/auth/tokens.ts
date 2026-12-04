import { prisma } from "../db";
import { randomToken, sha256 } from "../lib/crypto";
import { badRequest } from "../lib/http";

export type AuthTokenType = "INVITE" | "PASSWORD_RESET";

const HOUR = 60 * 60 * 1000;

export async function issueAuthToken(
  userId: string,
  type: AuthTokenType,
  ttlHours: number,
): Promise<string> {
  // Invalidate previous unused tokens of the same type for this user.
  await prisma.authToken.updateMany({
    where: { userId, type, usedAt: null },
    data: { usedAt: new Date() },
  });

  const token = randomToken(32);
  await prisma.authToken.create({
    data: {
      tokenHash: sha256(token),
      type,
      userId,
      expiresAt: new Date(Date.now() + ttlHours * HOUR),
    },
  });
  return token;
}

export async function issueInviteToken(userId: string): Promise<string> {
  return issueAuthToken(userId, "INVITE", 24 * 7);
}

export async function issuePasswordResetToken(userId: string): Promise<string> {
  return issueAuthToken(userId, "PASSWORD_RESET", 2);
}

export interface AuthTokenInfo {
  id: string;
  userId: string;
  type: AuthTokenType;
  expiresAt: Date;
  usedAt: Date | null;
}

async function findToken(token: string, type: AuthTokenType) {
  if (!token || token.length < 20) {
    return null;
  }
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!record || record.type !== type || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  return record;
}

/** Validate a token without consuming it (used to render the form). */
export async function peekAuthToken(
  token: string,
  type: AuthTokenType,
): Promise<AuthTokenInfo | null> {
  const record = await findToken(token, type);
  if (!record) {
    return null;
  }
  return {
    id: record.id,
    userId: record.userId,
    type,
    expiresAt: record.expiresAt,
    usedAt: record.usedAt,
  };
}

/** Validate and consume a token, returning the user id. */
export async function consumeAuthToken(token: string, type: AuthTokenType): Promise<string> {
  const record = await findToken(token, type);
  if (!record) {
    throw badRequest("Link non valido o scaduto. Richiedine uno nuovo.");
  }
  await prisma.authToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });
  return record.userId;
}
