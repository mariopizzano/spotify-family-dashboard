import { Router } from "express";
import { z } from "zod";
import type { Settings } from "@prisma/client";
import { prisma } from "../db";
import { requireAdmin } from "../auth/session";
import {
  asyncHandler,
  badRequest,
  conflict,
  notFound,
  parseBody,
  parseQuery,
} from "../lib/http";
import {
  daysInMonth,
  periodLabel,
  zonedDateTime,
} from "../lib/dates";
import { formatInTimeZone } from "date-fns-tz";
import { isoDateSchema } from "../lib/schemas";
import { CHARGE_STATUSES } from "../lib/constants";
import { splitCents } from "../lib/money";
import { getSettings } from "../settings/service";
import { chargeStatusFor, routeParam, sendManualReminder } from "./service";
import { serializeCharge, serializePeriod } from "./serialize";

const periodInclude = {
  charges: {
    select: { amountCents: true, paidCents: true, status: true, waived: true },
  },
} as const;

const detailInclude = {
  charges: {
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

const createSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

const updateSchema = z.object({
  notes: z.string().trim().max(2000).nullable().optional(),
  dueDate: isoDateSchema.optional(),
});

const chargeListSchema = z.object({
  periodId: z.string().trim().min(1).max(64).optional(),
  userId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(CHARGE_STATUSES).optional(),
});

const chargeUpdateSchema = z.object({
  amountCents: z.number().int().min(0).max(100_000_000).optional(),
  waived: z.boolean().optional(),
});

function endOfPeriodMonth(year: number, month: number, timezone: string): Date {
  return zonedDateTime(year, month, daysInMonth(year, month), 23, 59, timezone);
}

async function createPeriodWithCharges(year: number, month: number, settings: Settings) {
  const existing = await prisma.billingPeriod.findUnique({
    where: { year_month: { year, month } },
  });
  if (existing) {
    throw conflict("Esiste già un periodo per questo mese");
  }

  const dueDate = zonedDateTime(year, month, settings.dueDay, 12, 0, settings.timezone);
  const endOfMonth = endOfPeriodMonth(year, month, settings.timezone);
  const members = await prisma.user.findMany({
    where: { role: "MEMBER", status: "ACTIVE", joinedAt: { lte: endOfMonth } },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const amounts = splitCents(settings.monthlyCostCents, members.length);

  return prisma.billingPeriod.create({
    data: {
      year,
      month,
      label: periodLabel(year, month),
      totalCostCents: settings.monthlyCostCents,
      dueDate,
      status: "OPEN",
      charges: {
        create: members.map((member, index) => ({
          userId: member.id,
          amountCents: amounts[index] ?? 0,
          dueDate,
          status: "PENDING",
        })),
      },
    },
    include: periodInclude,
  });
}

/** Creates the current month period when the local day reached settings.billingDay. */
export async function ensureCurrentPeriod(settingsArg?: Settings): Promise<void> {
  const settings = settingsArg ?? (await getSettings());
  const timezone = settings.timezone;
  const now = new Date();
  const year = Number(formatInTimeZone(now, timezone, "yyyy"));
  const month = Number(formatInTimeZone(now, timezone, "MM"));
  const day = Number(formatInTimeZone(now, timezone, "d"));

  if (day < settings.billingDay) {
    return;
  }

  const existing = await prisma.billingPeriod.findUnique({
    where: { year_month: { year, month } },
  });
  if (existing) {
    return;
  }

  try {
    await createPeriodWithCharges(year, month, settings);
  } catch (error) {
    // A concurrent request may have created it in the meantime.
    const again = await prisma.billingPeriod.findUnique({
      where: { year_month: { year, month } },
    });
    if (again) {
      return;
    }
    throw error;
  }
}

export async function regeneratePeriod(periodId: string, settings: Settings) {
  const period = await prisma.billingPeriod.findUnique({ where: { id: periodId } });
  if (!period) {
    throw notFound("Periodo non trovato");
  }

  const endOfMonth = endOfPeriodMonth(period.year, period.month, settings.timezone);
  const members = await prisma.user.findMany({
    where: { role: "MEMBER", status: "ACTIVE", joinedAt: { lte: endOfMonth } },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const amounts = splitCents(period.totalCostCents, members.length);

  const existingCharges = await prisma.charge.findMany({ where: { periodId } });
  const byUser = new Map(existingCharges.map((charge) => [charge.userId, charge]));

  await prisma.$transaction(async (tx) => {
    for (let index = 0; index < members.length; index += 1) {
      const member = members[index]!;
      const amountCents = amounts[index] ?? 0;
      const charge = byUser.get(member.id);

      if (!charge) {
        await tx.charge.create({
          data: {
            periodId,
            userId: member.id,
            amountCents,
            dueDate: period.dueDate,
            status: "PENDING",
          },
        });
        continue;
      }

      if (!charge.waived && charge.paidCents === 0 && charge.amountCents !== amountCents) {
        await tx.charge.update({
          where: { id: charge.id },
          data: {
            amountCents,
            status: chargeStatusFor(amountCents, charge.paidCents, charge.waived),
          },
        });
      }
    }
  });

  return period;
}

export const periodsRouter = Router();

periodsRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const periods = await prisma.billingPeriod.findMany({
      orderBy: [{ year: "desc" }, { month: "desc" }],
      include: periodInclude,
    });

    res.json({ periods: periods.map((period) => serializePeriod(period, period.charges)) });
  }),
);

periodsRouter.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req.body);
    const settings = await getSettings();
    const period = await createPeriodWithCharges(input.year, input.month, settings);
    res.status(201).json({ period: serializePeriod(period, period.charges) });
  }),
);

periodsRouter.get(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const period = await prisma.billingPeriod.findUnique({
      where: { id: routeParam(req.params.id) },
      include: detailInclude,
    });
    if (!period) {
      throw notFound("Periodo non trovato");
    }

    res.json({
      period: {
        ...serializePeriod(period, period.charges),
        charges: period.charges.map(serializeCharge),
      },
    });
  }),
);

periodsRouter.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(updateSchema, req.body);
    const existing = await prisma.billingPeriod.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!existing) {
      throw notFound("Periodo non trovato");
    }

    const period = await prisma.billingPeriod.update({
      where: { id: existing.id },
      data: {
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      },
      include: periodInclude,
    });

    res.json({ period: serializePeriod(period, period.charges) });
  }),
);

periodsRouter.post(
  "/:id/generate",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    await regeneratePeriod(routeParam(req.params.id), settings);
    const period = await prisma.billingPeriod.findUnique({
      where: { id: routeParam(req.params.id) },
      include: detailInclude,
    });
    if (!period) {
      throw notFound("Periodo non trovato");
    }

    res.json({
      period: {
        ...serializePeriod(period, period.charges),
        charges: period.charges.map(serializeCharge),
      },
    });
  }),
);

periodsRouter.post(
  "/:id/close",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await prisma.billingPeriod.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!existing) {
      throw notFound("Periodo non trovato");
    }

    const period = await prisma.billingPeriod.update({
      where: { id: existing.id },
      data: { status: "CLOSED" },
      include: periodInclude,
    });

    res.json({ period: serializePeriod(period, period.charges) });
  }),
);

periodsRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await prisma.billingPeriod.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!existing) {
      throw notFound("Periodo non trovato");
    }

    const allocation = await prisma.paymentAllocation.findFirst({
      where: { charge: { periodId: existing.id } },
      select: { id: true },
    });
    if (allocation) {
      throw conflict("Impossibile eliminare un periodo con pagamenti registrati");
    }

    // Charges are removed by the relation cascade.
    await prisma.billingPeriod.delete({ where: { id: existing.id } });
    res.status(204).end();
  }),
);

export const chargesRouter = Router();

chargesRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const query = parseQuery(chargeListSchema, req.query);
    const charges = await prisma.charge.findMany({
      where: {
        ...(query.periodId ? { periodId: query.periodId } : {}),
        ...(query.userId ? { userId: query.userId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        period: true,
      },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
    });

    res.json({ charges: charges.map(serializeCharge) });
  }),
);

chargesRouter.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(chargeUpdateSchema, req.body);
    const existing = await prisma.charge.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!existing) {
      throw notFound("Addebito non trovato");
    }

    if (input.amountCents !== undefined && input.amountCents < existing.paidCents) {
      throw badRequest("L'importo non può essere inferiore a quanto già pagato");
    }

    const amountCents = input.amountCents ?? existing.amountCents;
    const waived = input.waived ?? existing.waived;
    const status = chargeStatusFor(amountCents, existing.paidCents, waived);

    const charge = await prisma.charge.update({
      where: { id: existing.id },
      data: { amountCents, waived, status },
      include: {
        user: { select: { id: true, name: true, email: true } },
        period: true,
      },
    });

    res.json({ charge: serializeCharge(charge) });
  }),
);

chargesRouter.post(
  "/:id/remind",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const sent = await sendManualReminder(routeParam(req.params.id));
    res.json({ sent });
  }),
);
