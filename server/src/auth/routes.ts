import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../db";
import { env } from "../env";
import { recordAudit } from "../lib/audit";
import {
  asyncHandler,
  badRequest,
  conflict,
  forbidden,
  parseBody,
  parseQuery,
  unauthorized,
} from "../lib/http";
import { emailSchema, nameSchema, passwordSchema } from "../lib/schemas";
import { hashPassword } from "../lib/crypto";
import { sendPasswordResetEmail } from "../mail/service";
import { getSettings } from "../settings/service";
import { regeneratePeriod } from "../billing/periods";
import { createSession, destroySession, requireAuth } from "./session";
import { findUserByEmail, setUserPassword, verifyUserPassword } from "./service";
import { consumeAuthToken, issuePasswordResetToken, peekAuthToken } from "./tokens";
import { toPublicUser } from "./types";

const tokenSchema = z.string().trim().min(1).max(200);

/** Rate-limit response, kept in the API error envelope. */
const LIMIT_MESSAGE = "Troppi tentativi. Riprova più tardi.";

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: "TOO_MANY_REQUESTS", message: LIMIT_MESSAGE },
    });
  },
});

const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: "TOO_MANY_REQUESTS", message: LIMIT_MESSAGE },
    });
  },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: "TOO_MANY_REQUESTS", message: LIMIT_MESSAGE },
    });
  },
});

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

const forgotSchema = z.object({
  email: emailSchema,
});

const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});

const resetSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

const inviteTokenSchema = z.object({
  token: tokenSchema,
});

const acceptInviteSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const authRouter = Router();

authRouter.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const input = parseBody(loginSchema, req.body);
    const user = await findUserByEmail(input.email);

    // Generic message for every failure reason (unknown user, inactive, bad password).
    if (
      !user ||
      user.status !== "ACTIVE" ||
      !(await verifyUserPassword(user, input.password))
    ) {
      throw unauthorized("Email o password non corretti");
    }

    await createSession(user.id, req, res);
    await recordAudit({
      actorId: user.id,
      action: "LOGIN",
      entity: "User",
      entityId: user.id,
    });

    res.json({ user: toPublicUser(user) });
  }),
);

authRouter.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    await destroySession(req, res);
    res.status(204).end();
  }),
);

authRouter.get(
  "/registration",
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    res.json({ open: settings.registrationOpen, planName: settings.planName });
  }),
);

authRouter.post(
  "/register",
  registerLimiter,
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    if (!settings.registrationOpen) {
      throw forbidden("Le registrazioni sono chiuse. Contatta l'amministratore.");
    }

    const input = parseBody(registerSchema, req.body);
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw conflict("Esiste già un account con questa email.");
    }

    const user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(input.password),
        role: "MEMBER",
        status: "ACTIVE",
      },
    });

    await createSession(user.id, req, res);
    await recordAudit({
      actorId: user.id,
      action: "MEMBER_SELF_REGISTERED",
      entity: "User",
      entityId: user.id,
    });

    // Best effort: add the new member to the current open period so they see
    // their quota immediately instead of waiting for a manual regeneration.
    try {
      const now = new Date();
      const year = Number(formatInTimeZone(now, settings.timezone, "yyyy"));
      const month = Number(formatInTimeZone(now, settings.timezone, "MM"));
      const period = await prisma.billingPeriod.findUnique({
        where: { year_month: { year, month } },
      });
      if (period?.status === "OPEN") {
        await regeneratePeriod(period.id, settings);
      }
    } catch (error) {
      console.error("[auth] unable to add the new member to the current period", error);
    }

    res.status(201).json({ user: toPublicUser(user) });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = req.user;
    if (!current) {
      throw unauthorized();
    }

    // The session user is a subset; fetch the row for createdAt.
    const user = await prisma.user.findUnique({ where: { id: current.id } });
    if (!user) {
      throw unauthorized();
    }

    res.json({ user: toPublicUser(user) });
  }),
);

authRouter.post(
  "/forgot-password",
  forgotLimiter,
  asyncHandler(async (req, res) => {
    const input = parseBody(forgotSchema, req.body);
    const user = await findUserByEmail(input.email);

    if (user && user.status === "ACTIVE") {
      const token = await issuePasswordResetToken(user.id);
      const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
      try {
        await sendPasswordResetEmail(
          { id: user.id, name: user.name, email: user.email },
          link,
        );
      } catch (error) {
        // Mail failures must not leak or break the flow.
        console.error("[auth] unable to send password reset email", error);
      }

      await recordAudit({
        actorId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        entity: "User",
        entityId: user.id,
      });
    }

    // Always 204, even for unknown/inactive emails: no user enumeration.
    res.status(204).end();
  }),
);

authRouter.post(
  "/reset-password",
  asyncHandler(async (req, res) => {
    const input = parseBody(resetSchema, req.body);
    const userId = await consumeAuthToken(input.token, "PASSWORD_RESET");

    await setUserPassword(userId, input.password);
    await recordAudit({
      actorId: userId,
      action: "PASSWORD_RESET",
      entity: "User",
      entityId: userId,
    });

    res.status(204).end();
  }),
);

authRouter.get(
  "/invite",
  asyncHandler(async (req, res) => {
    const query = parseQuery(inviteTokenSchema, req.query);
    const info = await peekAuthToken(query.token, "INVITE");
    if (!info) {
      throw badRequest("Link non valido o scaduto");
    }

    const user = await prisma.user.findUnique({ where: { id: info.userId } });
    if (!user) {
      throw badRequest("Link non valido o scaduto");
    }

    res.json({ email: user.email, name: user.name });
  }),
);

authRouter.post(
  "/accept-invite",
  asyncHandler(async (req, res) => {
    const input = parseBody(acceptInviteSchema, req.body);
    const userId = await consumeAuthToken(input.token, "INVITE");

    await setUserPassword(userId, input.password);
    const user = await prisma.user.update({
      where: { id: userId },
      data: { status: "ACTIVE" },
    });

    await createSession(user.id, req, res);
    await recordAudit({
      actorId: user.id,
      action: "INVITE_ACCEPTED",
      entity: "User",
      entityId: user.id,
    });

    res.json({ user: toPublicUser(user) });
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = req.user;
    if (!current) {
      throw unauthorized();
    }

    const input = parseBody(changePasswordSchema, req.body);
    const user = await prisma.user.findUnique({ where: { id: current.id } });
    if (!user || !(await verifyUserPassword(user, input.currentPassword))) {
      throw badRequest("La password attuale non è corretta");
    }

    // Keep the current device logged in, revoke every other session.
    await setUserPassword(user.id, input.newPassword, req.sessionId);
    await recordAudit({
      actorId: user.id,
      action: "PASSWORD_CHANGED",
      entity: "User",
      entityId: user.id,
    });

    res.status(204).end();
  }),
);
