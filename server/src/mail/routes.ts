import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "../auth/session";
import { prisma } from "../db";
import { EMAIL_STATUSES, EMAIL_TYPES } from "../lib/constants";
import { asyncHandler, parseBody, parseQuery, unauthorized } from "../lib/http";
import { emailSchema, paginationArgs, paginationSchema } from "../lib/schemas";
import { sendTestEmail } from "./service";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const logQuerySchema = paginationSchema.extend({
  type: z.preprocess(emptyToUndefined, z.enum(EMAIL_TYPES).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(EMAIL_STATUSES).optional()),
  userId: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(64).optional(),
  ),
});

const testSchema = z.object({
  to: emailSchema.optional(),
});

export const mailRouter = Router();

// Mail log and test sending are admin-only.
mailRouter.use(requireAdmin);

mailRouter.get(
  "/log",
  asyncHandler(async (req, res) => {
    const query = parseQuery(logQuerySchema, req.query);
    const where = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.emailLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        ...paginationArgs(query),
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.emailLog.count({ where }),
    ]);

    res.json({
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        user: row.user,
        to: row.to,
        type: row.type,
        subject: row.subject,
        status: row.status,
        error: row.error,
        meta: row.meta,
        sentAt: row.sentAt ? row.sentAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }),
);

mailRouter.post(
  "/test",
  asyncHandler(async (req, res) => {
    const input = parseBody(testSchema, req.body ?? {});
    const to = input.to ?? req.user?.email;
    if (!to) {
      throw unauthorized();
    }

    const result = await sendTestEmail(to);
    res.json(
      result.ok ? { sent: true } : { sent: false, error: result.error },
    );
  }),
);
