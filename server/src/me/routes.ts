import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireActive, requireAuth } from "../auth/session";
import {
  ApiError,
  asyncHandler,
  badRequest,
  notFound,
  parseBody,
} from "../lib/http";
import { isoDateSchema } from "../lib/schemas";
import { startOfLocalDay } from "../lib/dates";
import { PAYMENT_METHODS } from "../lib/constants";
import { getSettings } from "../settings/service";
import { recordAudit } from "../lib/audit";
import {
  balanceFromCharges,
  outstandingFromCharges,
  paymentInclude,
} from "../billing/service";
import { debtDueDateCutoff } from "../billing/debt";
import {
  paymentInfoFromSettings,
  serializeCharge,
  serializePayment,
  serializeReport,
  serializeUser,
} from "../billing/serialize";

const createReportSchema = z.object({
  amountCents: z.number().int().positive().max(100_000_000),
  paidAt: isoDateSchema,
  method: z.enum(PAYMENT_METHODS),
  chargeId: z.string().trim().min(1).max(64).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

const reportInclude = {
  user: { select: { id: true, name: true, email: true } },
  charge: { include: { period: true } },
} as const;

const DAILY_REPORT_LIMIT = 5;

export const meRouter = Router();

meRouter.get(
  "/summary",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const settings = await getSettings();

    const [user, charges, payments, reports] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.charge.findMany({
        where: { userId },
        include: { period: true },
        orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.payment.findMany({
        where: { userId },
        include: paymentInclude,
        orderBy: { paidAt: "desc" },
        take: 50,
      }),
      prisma.paymentReport.findMany({
        where: { userId },
        include: reportInclude,
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    if (!user) {
      throw notFound("Utente non trovato");
    }

    // Quotas are visible from day 1 but count as debt only from `debtLeadDays`
    // before the due date, so an early payment does not make the member "owed".
    const debtCutoff = debtDueDateCutoff(
      new Date(),
      settings.debtLeadDays,
      settings.timezone,
    );
    const debtCharges = charges.filter(
      (charge) => charge.dueDate.getTime() < debtCutoff.getTime(),
    );
    const activeCharges = charges.filter((charge) => !charge.waived);
    const totalChargedCents = activeCharges.reduce(
      (total, charge) => total + charge.amountCents,
      0,
    );
    const totalPaidCents = activeCharges.reduce(
      (total, charge) => total + charge.paidCents,
      0,
    );
    const nextDue = charges
      .filter(
        (charge) =>
          !charge.waived && (charge.status === "PENDING" || charge.status === "PARTIAL"),
      )
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];

    res.json({
      user: serializeUser(user),
      balanceCents: balanceFromCharges(debtCharges),
      outstandingCents: outstandingFromCharges(debtCharges),
      totalChargedCents,
      totalPaidCents,
      nextDueDate: nextDue ? nextDue.dueDate.toISOString() : null,
      charges: charges.slice(0, 36).map(serializeCharge),
      payments: payments.map(serializePayment),
      reports: reports.map(serializeReport),
      payment: paymentInfoFromSettings(settings),
    });
  }),
);

meRouter.get(
  "/charges",
  requireAuth,
  asyncHandler(async (req, res) => {
    const charges = await prisma.charge.findMany({
      where: { userId: req.user!.id },
      include: { period: true },
      orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
    });

    res.json({ charges: charges.map(serializeCharge) });
  }),
);

meRouter.get(
  "/payments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const payments = await prisma.payment.findMany({
      where: { userId: req.user!.id },
      include: paymentInclude,
      orderBy: { paidAt: "desc" },
    });

    res.json({ payments: payments.map(serializePayment) });
  }),
);

meRouter.post(
  "/reports",
  requireAuth,
  requireActive,
  asyncHandler(async (req, res) => {
    const input = parseBody(createReportSchema, req.body);
    const userId = req.user!.id;
    const settings = await getSettings();

    if (input.chargeId) {
      const charge = await prisma.charge.findUnique({ where: { id: input.chargeId } });
      if (!charge || charge.userId !== userId) {
        throw badRequest("Addebito non valido");
      }
    }

    const reportsToday = await prisma.paymentReport.count({
      where: {
        userId,
        createdAt: { gte: startOfLocalDay(new Date(), settings.timezone) },
      },
    });
    if (reportsToday >= DAILY_REPORT_LIMIT) {
      throw new ApiError(
        429,
        "TOO_MANY_REQUESTS",
        "Hai raggiunto il limite di 5 segnalazioni al giorno",
      );
    }

    const report = await prisma.paymentReport.create({
      data: {
        userId,
        chargeId: input.chargeId ?? null,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        method: input.method,
        note: input.note ?? null,
        status: "PENDING",
      },
      include: reportInclude,
    });

    await recordAudit({
      actorId: userId,
      action: "REPORT_SUBMITTED",
      entity: "PaymentReport",
      entityId: report.id,
      data: { amountCents: input.amountCents },
    });

    res.status(201).json({ report: serializeReport(report) });
  }),
);
