import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db";
import { env } from "../env";
import { randomToken, sha256 } from "../lib/crypto";
import { forbidden, unauthorized } from "../lib/http";
import { toSessionUser } from "./types";

export const SESSION_COOKIE = "sfd_session";
export const SESSION_TTL_DAYS = 30;
const RENEW_BEFORE_DAYS = 7;

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    expires,
    path: "/",
  };
}

export async function createSession(userId: string, req: Request, res: Response) {
  const token = randomToken(32);
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
      ip: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
    },
  });

  res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
  return { expiresAt };
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token === "string" && token.length > 0) {
    await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  }
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export async function attachSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== "string" || token.length < 10) {
      next();
      return;
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });

    if (!session) {
      res.clearCookie(SESSION_COOKIE, { path: "/" });
      next();
      return;
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      res.clearCookie(SESSION_COOKIE, { path: "/" });
      next();
      return;
    }

    if (session.user.status === "SUSPENDED") {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      res.clearCookie(SESSION_COOKIE, { path: "/" });
      next();
      return;
    }

    req.sessionId = session.id;
    req.user = toSessionUser(session.user);

    const renewThreshold = Date.now() + RENEW_BEFORE_DAYS * 24 * 60 * 60 * 1000;
    if (session.expiresAt.getTime() < renewThreshold) {
      const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
      await prisma.session
        .update({ where: { id: session.id }, data: { expiresAt } })
        .catch(() => undefined);
      res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
    }

    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  if (req.user.role !== "ADMIN") {
    next(forbidden("Solo un amministratore può eseguire questa operazione"));
    return;
  }
  next();
}

export function requireActive(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(unauthorized());
    return;
  }
  if (req.user.status !== "ACTIVE") {
    next(forbidden("Account non attivo"));
    return;
  }
  next();
}
