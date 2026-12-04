import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import { requireAdmin } from "../auth/session";
import { asyncHandler, badRequest, notFound, parseBody, parseQuery } from "../lib/http";
import { isoDateSchema, paginationArgs, paginationSchema } from "../lib/schemas";
import {
  addDaysInZone,
  formatDateShort,
  startOfLocalDay,
} from "../lib/dates";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "../lib/constants";
import { formatCentsPlain } from "../lib/money";
import { getSettings } from "../settings/service";
import { recordAudit } from "../lib/audit";
import {
  allocatePaymentFifo,
  chargeStatusFor,
  paymentInclude,
  reversePaymentAllocations,
  routeParam,
  toReminderSettings,
  type AllocationSummary,
} from "./service";
import { serializePayment } from "./serialize";
import { sendPaymentConfirmedEmail } from "../mail/service";

const filterSchema = z.object({
  userId: z.string().trim().min(1).max(64).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
});

const listSchema = paginationSchema.extend(filterSchema.shape);

const createSchema = z.object({
  userId: z.string().trim().min(1).max(64),
  amountCents: z.number().int().positive().max(100_000_000),
  paidAt: isoDateSchema,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  /** When set, this period's quota is paid first, then the rest FIFO. */
  periodId: z.string().trim().min(1).max(64).optional(),
});

type PaymentFilters = z.infer<typeof filterSchema>;

function buildWhere(query: PaymentFilters, timezone: string): Prisma.PaymentWhereInput {
  const where: Prisma.PaymentWhereInput = {};

  if (query.userId) {
    where.userId = query.userId;
  }
  if (query.method) {
    where.method = query.method;
  }
  if (query.from || query.to) {
    const paidAt: Prisma.DateTimeFilter = {};
    if (query.from) {
      paidAt.gte = startOfLocalDay(query.from, timezone);
    }
    if (query.to) {
      paidAt.lt = addDaysInZone(startOfLocalDay(query.to, timezone), 1, timezone);
    }
    where.paidAt = paidAt;
  }

  return where;
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[";\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

async function notifyPaymentConfirmed(
  payment: {
    user: { id: string; name: string; email: string };
    amountCents: number;
    paidAt: Date;
    method: string;
    reference: string | null;
    notes: string | null;
  },
  periodLabel: string | null,
): Promise<void> {
  try {
    const settings = await getSettings();
    await sendPaymentConfirmedEmail({
      user: payment.user,
      payment: {
        amountCents: payment.amountCents,
        paidAt: payment.paidAt,
        method: payment.method,
        reference: payment.reference,
        notes: payment.notes,
      },
      settings: toReminderSettings(settings),
      appUrl: env.APP_URL,
      periodLabel,
    });
  } catch (error) {
    console.error("[billing] unable to send payment confirmation", error);
  }
}

export const paymentsRouter = Router();

paymentsRouter.get(
  "/export.csv",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const query = parseQuery(filterSchema, req.query);
    const settings = await getSettings();
    const payments = await prisma.payment.findMany({
      where: buildWhere(query, settings.timezone),
      include: paymentInclude,
      orderBy: { paidAt: "desc" },
    });

    const header = [
      "Data",
      "Membro",
      "Email",
      "Importo",
      "Metodo",
      "Riferimento",
      "Note",
      "Quote",
    ];
    const rows = payments.map((payment) => [
      formatDateShort(payment.paidAt, settings.timezone),
      payment.user?.name ?? "",
      payment.user?.email ?? "",
      formatCentsPlain(payment.amountCents),
      PAYMENT_METHOD_LABELS[payment.method as PaymentMethod] ?? payment.method,
      payment.reference,
      payment.notes,
      payment.allocations.map((allocation) => allocation.charge.period.label).join(", "),
    ]);

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => csvCell(cell)).join(";"))
      .join("\r\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="pagamenti.csv"');
    res.send(csv);
  }),
);

paymentsRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const query = parseQuery(listSchema, req.query);
    const settings = await getSettings();
    const where = buildWhere(query, settings.timezone);

    const [payments, total] = await prisma.$transaction([
      prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: { paidAt: "desc" },
        ...paginationArgs(query),
      }),
      prisma.payment.count({ where }),
    ]);

    res.json({
      items: payments.map(serializePayment),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }),
);

paymentsRouter.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req.body);
    const user = await prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) {
      throw notFound("Membro non trovato");
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          userId: input.userId,
          amountCents: input.amountCents,
          paidAt: input.paidAt,
          method: input.method,
          reference: input.reference ?? null,
          notes: input.notes ?? null,
          recordedById: req.user?.id ?? null,
        },
      });

      // Optional explicit period: pay that quota first, then fall back to FIFO.
      const allocations: AllocationSummary[] = [];
      let remaining = input.amountCents;
      if (input.periodId) {
        const charge = await tx.charge.findUnique({
          where: {
            periodId_userId: { periodId: input.periodId, userId: input.userId },
          },
        });
        if (!charge) {
          throw badRequest("Questo membro non ha una quota nel periodo scelto");
        }
        const owed = charge.waived
          ? 0
          : Math.max(charge.amountCents - charge.paidCents, 0);
        if (owed > 0) {
          const amountCents = Math.min(owed, remaining);
          const paidCents = charge.paidCents + amountCents;
          await tx.charge.update({
            where: { id: charge.id },
            data: {
              paidCents,
              status: chargeStatusFor(charge.amountCents, paidCents, false),
            },
          });
          await tx.paymentAllocation.create({
            data: { paymentId: payment.id, chargeId: charge.id, amountCents },
          });
          allocations.push({ chargeId: charge.id, amountCents });
          remaining -= amountCents;
        }
      }

      const fifo =
        remaining > 0
          ? await allocatePaymentFifo(tx, {
              paymentId: payment.id,
              userId: input.userId,
              amountCents: remaining,
            })
          : { allocations: [], unallocatedCents: 0 };

      return {
        paymentId: payment.id,
        allocations: [...allocations, ...fifo.allocations],
        unallocatedCents: fifo.unallocatedCents,
      };
    });

    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "PAYMENT_RECORDED",
      entity: "Payment",
      entityId: result.paymentId,
      data: {
        userId: input.userId,
        amountCents: input.amountCents,
        periodId: input.periodId ?? null,
        allocations: result.allocations,
        unallocatedCents: result.unallocatedCents,
      },
    });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: result.paymentId },
      include: paymentInclude,
    });

    await notifyPaymentConfirmed(
      {
        user: { id: user.id, name: user.name, email: user.email },
        amountCents: payment.amountCents,
        paidAt: payment.paidAt,
        method: payment.method,
        reference: payment.reference,
        notes: payment.notes,
      },
      payment.allocations[0]?.charge.period.label ?? null,
    );

    res.status(201).json({
      payment: serializePayment(payment),
      unallocatedCents: result.unallocatedCents,
    });
  }),
);

paymentsRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const payment = await prisma.payment.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { allocations: true },
    });
    if (!payment) {
      throw notFound("Pagamento non trovato");
    }

    await prisma.$transaction(async (tx) => {
      await reversePaymentAllocations(tx, payment.id, payment.allocations);
      await tx.payment.delete({ where: { id: payment.id } });
    });

    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "PAYMENT_DELETED",
      entity: "Payment",
      entityId: payment.id,
      data: {
        userId: payment.userId,
        amountCents: payment.amountCents,
        allocations: payment.allocations.map((allocation) => ({
          chargeId: allocation.chargeId,
          amountCents: allocation.amountCents,
        })),
      },
    });

    res.status(204).end();
  }),
);
