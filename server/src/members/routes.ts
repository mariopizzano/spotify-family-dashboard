import { Prisma, type User } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../auth/session";
import { refreshOpenPeriod } from "../billing/periods";
import { prisma } from "../db";
import { recordAudit } from "../lib/audit";
import { USER_STATUSES } from "../lib/constants";
import { hashPassword, randomPassword } from "../lib/crypto";
import { asyncHandler, badRequest, conflict, notFound, parseBody, parseQuery } from "../lib/http";
import { emailSchema, idSchema, isoDateSchema, nameSchema } from "../lib/schemas";
import {
  findMember,
  getMemberDetail,
  listMembers,
  sendMemberInvite,
  sendMemberPasswordReset,
  serializeMember,
  serializeMemberWithCurrentDebt,
} from "./service";

const listQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(USER_STATUSES).optional(),
});

const createSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  spotifyName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  joinedAt: isoDateSchema.optional(),
});

const updateSchema = z.object({
  name: nameSchema.optional(),
  email: emailSchema.optional(),
  spotifyName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(USER_STATUSES).optional(),
  joinedAt: isoDateSchema.optional(),
});

const memberParamsSchema = z.object({ id: idSchema });

/** Friendly duplicate-email error instead of the generic Prisma P2002 mapping. */
function mapWriteError(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return conflict("Esiste già un membro con questa email");
  }
  return error;
}

/** Serialize a freshly created/updated row without aggregates. */
function memberFromUser(user: User) {
  return serializeMember({ ...user, charges: [], payments: [] });
}

export const membersRouter = Router();

// Every members endpoint is admin-only.
membersRouter.use(requireAuth, requireAdmin);

membersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = parseQuery(listQuerySchema, req.query);
    res.json({ members: await listMembers(query) });
  }),
);

membersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req.body);

    let member: User;
    try {
      member = await prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          spotifyName: input.spotifyName ?? null,
          joinedAt: input.joinedAt,
          role: "MEMBER",
          status: "INVITED",
          // Random password: the account cannot log in before accepting the invite.
          passwordHash: await hashPassword(randomPassword()),
        },
      });
    } catch (error) {
      throw mapWriteError(error);
    }

    const inviteSent = await sendMemberInvite(member);
    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "MEMBER_CREATED",
      entity: "User",
      entityId: member.id,
      data: { inviteSent },
    });

    res.status(201).json({ member: memberFromUser(member), inviteSent });
  }),
);

membersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = parseBody(memberParamsSchema, req.params);
    const detail = await getMemberDetail(id);
    if (!detail) {
      throw notFound("Membro non trovato");
    }
    res.json(detail);
  }),
);

membersRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = parseBody(memberParamsSchema, req.params);
    const existing = await findMember(id);
    if (!existing) {
      throw notFound("Membro non trovato");
    }

    const input = parseBody(updateSchema, req.body);

    if (
      existing.role === "ADMIN" &&
      input.status !== undefined &&
      input.status !== "ACTIVE"
    ) {
      throw badRequest("L'amministratore deve restare attivo");
    }

    let updated: User;
    try {
      updated = await prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.spotifyName !== undefined ? { spotifyName: input.spotifyName } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.joinedAt !== undefined ? { joinedAt: input.joinedAt } : {}),
        },
      });
    } catch (error) {
      throw mapWriteError(error);
    }

    if (updated.status === "SUSPENDED") {
      await prisma.session.deleteMany({ where: { userId: updated.id } });
    }

    // Status or join date changes alter the split: re-price the open period.
    if (input.status !== undefined || input.joinedAt !== undefined) {
      try {
        await refreshOpenPeriod();
      } catch (error) {
        console.error("[members] unable to re-split the current period", error);
      }
    }

    const member = await findMember(updated.id);
    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "MEMBER_UPDATED",
      entity: "User",
      entityId: updated.id,
    });

    res.json({
      member: member ? await serializeMemberWithCurrentDebt(member) : memberFromUser(updated),
    });
  }),
);

membersRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = parseBody(memberParamsSchema, req.params);
    const existing = await findMember(id);
    if (!existing) {
      throw notFound("Membro non trovato");
    }

    if (existing.role === "ADMIN") {
      throw badRequest("L'amministratore non può essere sospeso");
    }

    // Soft delete: keep history, revoke access.
    await prisma.user.update({
      where: { id: existing.id },
      data: { status: "SUSPENDED" },
    });
    await prisma.session.deleteMany({ where: { userId: existing.id } });

    try {
      await refreshOpenPeriod();
    } catch (error) {
      console.error("[members] unable to re-split the current period", error);
    }

    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "MEMBER_SUSPENDED",
      entity: "User",
      entityId: existing.id,
    });

    res.status(204).end();
  }),
);

membersRouter.post(
  "/:id/invite",
  asyncHandler(async (req, res) => {
    const { id } = parseBody(memberParamsSchema, req.params);
    const member = await findMember(id);
    if (!member) {
      throw notFound("Membro non trovato");
    }

    if (member.role === "ADMIN") {
      throw badRequest("L'amministratore non riceve inviti");
    }

    const sent = await sendMemberInvite(member);
    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "MEMBER_INVITED",
      entity: "User",
      entityId: member.id,
      data: { sent },
    });

    res.json({ sent });
  }),
);

membersRouter.post(
  "/:id/reset-password",
  asyncHandler(async (req, res) => {
    const { id } = parseBody(memberParamsSchema, req.params);
    const member = await findMember(id);
    if (!member) {
      throw notFound("Membro non trovato");
    }

    const sent = await sendMemberPasswordReset(member);
    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "MEMBER_PASSWORD_RESET_SENT",
      entity: "User",
      entityId: member.id,
      data: { sent },
    });

    res.json({ sent });
  }),
);
