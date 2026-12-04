import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { env } from "../env";
import { requireAdmin } from "../auth/session";
import { asyncHandler, conflict, notFound, parseBody, parseQuery } from "../lib/http";
import { isoDateSchema } from "../lib/schemas";
import { PAYMENT_METHODS, REPORT_STATUSES } from "../lib/constants";
import { getSettings } from "../settings/service";
import { recordAudit } from "../lib/audit";
import {
  allocatePaymentFifo,
  paymentInclude,
  routeParam,
  toReminderSettings,
} from "./service";
import { serializePayment, serializeReport } from "./serialize";
import {
  sendPaymentConfirmedEmail,
  sendPaymentRejectedEmail,
} from "../mail/service";

const listSchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
});

const approveSchema = z.object({
  amountCents: z.number().int().positive().max(100_000_000).optional(),
  paidAt: isoDateSchema.optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const rejectSchema = z.object({
  adminNote: z.string().trim().max(2000).nullable().optional(),
});

const reportInclude = {
  user: { select: { id: true, name: true, email: true } },
  charge: { include: { period: true } },
} as const;

export const reportsRouter = Router();

reportsRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const query = parseQuery(listSchema, req.query);
    const reports = await prisma.paymentReport.findMany({
      where: query.status ? { status: query.status } : {},
      include: reportInclude,
      orderBy: { createdAt: "desc" },
    });

    res.json({ reports: reports.map(serializeReport) });
  }),
);

reportsRouter.post(
  "/:id/approve",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(approveSchema, req.body);
    const report = await prisma.paymentReport.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { user: true },
    });
    if (!report) {
      throw notFound("Segnalazione non trovata");
    }
    if (report.status !== "PENDING") {
      throw conflict("La segnalazione è già stata gestita");
    }

    const amountCents = input.amountCents ?? report.amountCents;
    const paidAt = input.paidAt ?? report.paidAt;
    const method = input.method ?? report.method;
    const settings = await getSettings();

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          userId: report.userId,
          amountCents,
          paidAt,
          method,
          notes: input.notes ?? report.note,
          recordedById: req.user?.id ?? null,
        },
      });
      const allocation = await allocatePaymentFifo(tx, {
        paymentId: payment.id,
        userId: report.userId,
        amountCents,
      });
      await tx.paymentReport.update({
        where: { id: report.id },
        data: {
          status: "APPROVED",
          reviewedById: req.user?.id ?? null,
          reviewedAt: new Date(),
          paymentId: payment.id,
        },
      });
      return { paymentId: payment.id, allocations: allocation.allocations };
    });

    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "REPORT_APPROVED",
      entity: "PaymentReport",
      entityId: report.id,
      data: {
        paymentId: result.paymentId,
        amountCents,
        allocations: result.allocations,
      },
    });

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: result.paymentId },
      include: paymentInclude,
    });

    try {
      await sendPaymentConfirmedEmail({
        user: { id: report.user.id, name: report.user.name, email: report.user.email },
        payment: {
          amountCents: payment.amountCents,
          paidAt: payment.paidAt,
          method: payment.method,
          reference: payment.reference,
          notes: payment.notes,
        },
        settings: toReminderSettings(settings),
        appUrl: env.APP_URL,
        periodLabel: payment.allocations[0]?.charge.period.label ?? null,
      });
    } catch (error) {
      console.error("[billing] unable to send payment confirmation", error);
    }

    res.json({ payment: serializePayment(payment) });
  }),
);

reportsRouter.post(
  "/:id/reject",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = parseBody(rejectSchema, req.body);
    const report = await prisma.paymentReport.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { user: true },
    });
    if (!report) {
      throw notFound("Segnalazione non trovata");
    }
    if (report.status !== "PENDING") {
      throw conflict("La segnalazione è già stata gestita");
    }

    const settings = await getSettings();
    const updated = await prisma.paymentReport.update({
      where: { id: report.id },
      data: {
        status: "REJECTED",
        reviewedById: req.user?.id ?? null,
        reviewedAt: new Date(),
        adminNote: input.adminNote ?? null,
      },
      include: reportInclude,
    });

    await recordAudit({
      actorId: req.user?.id ?? null,
      action: "REPORT_REJECTED",
      entity: "PaymentReport",
      entityId: report.id,
    });

    try {
      await sendPaymentRejectedEmail({
        user: { id: report.user.id, name: report.user.name, email: report.user.email },
        report: {
          amountCents: report.amountCents,
          paidAt: report.paidAt,
          method: report.method,
          note: report.note,
          adminNote: input.adminNote ?? null,
        },
        settings: toReminderSettings(settings),
        appUrl: env.APP_URL,
      });
    } catch (error) {
      console.error("[billing] unable to send rejection email", error);
    }

    res.json({ report: serializeReport(updated) });
  }),
);
