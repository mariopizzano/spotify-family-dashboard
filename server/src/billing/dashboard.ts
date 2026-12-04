import { Router } from "express";
import { prisma } from "../db";
import { requireAdmin } from "../auth/session";
import { asyncHandler } from "../lib/http";
import {
  endOfMonthInZone,
  periodLabel,
  startOfMonthInZone,
} from "../lib/dates";
import { formatInTimeZone } from "date-fns-tz";
import { getSettings } from "../settings/service";
import { paymentInclude } from "./service";
import { debtDueDateCutoff } from "./debt";
import { serializeCharge, serializePayment, serializePeriod } from "./serialize";

interface MonthKey {
  year: number;
  month: number;
}

function lastTwelveMonths(currentYear: number, currentMonth: number): MonthKey[] {
  const months: MonthKey[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(currentYear, currentMonth - 1 - offset, 1));
    months.push({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 });
  }
  return months;
}

export const dashboardRouter = Router();

dashboardRouter.get(
  "/",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const timezone = settings.timezone;
    const now = new Date();
    const currentYear = Number(formatInTimeZone(now, timezone, "yyyy"));
    const currentMonth = Number(formatInTimeZone(now, timezone, "MM"));
    const monthStart = startOfMonthInZone(now, timezone);
    const monthEnd = endOfMonthInZone(now, timezone);
    const months = lastTwelveMonths(currentYear, currentMonth);
    // Quotas are visible from the beginning of the month, but they only count
    // as debt from `debtLeadDays` before the due date (e.g. the 15th).
    const debtCutoff = debtDueDateCutoff(now, settings.debtLeadDays, timezone);

    const [
      periods,
      collectedThisMonth,
      outstandingCharges,
      activeMembers,
      overdueRows,
      pendingReports,
      upcoming,
      recentPayments,
      groupedDebtors,
    ] = await Promise.all([
      prisma.billingPeriod.findMany({
        where: { OR: months.map((month) => ({ year: month.year, month: month.month })) },
        include: {
          charges: {
            select: { amountCents: true, paidCents: true, status: true, waived: true },
          },
        },
      }),
      prisma.payment.aggregate({
        _sum: { amountCents: true },
        where: { paidAt: { gte: monthStart, lte: monthEnd } },
      }),
      prisma.charge.findMany({
        where: { waived: false, dueDate: { lt: debtCutoff } },
        select: { amountCents: true, paidCents: true },
      }),
      prisma.user.count({ where: { status: "ACTIVE" } }),
      prisma.charge.findMany({
        where: {
          waived: false,
          status: { in: ["PENDING", "PARTIAL"] },
          dueDate: { lt: now },
        },
        select: { userId: true },
        distinct: ["userId"],
      }),
      prisma.paymentReport.count({ where: { status: "PENDING" } }),
      prisma.charge.findMany({
        where: { waived: false, status: { in: ["PENDING", "PARTIAL"] } },
        include: {
          user: { select: { id: true, name: true, email: true } },
          period: true,
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        take: 5,
      }),
      prisma.payment.findMany({
        include: paymentInclude,
        orderBy: { paidAt: "desc" },
        take: 5,
      }),
      prisma.charge.groupBy({
        by: ["userId"],
        where: { waived: false, dueDate: { lt: debtCutoff } },
        _sum: { amountCents: true, paidCents: true },
      }),
    ]);

    const periodsByKey = new Map(
      periods.map((period) => [`${period.year}-${period.month}`, period]),
    );
    const currentPeriodRow = periodsByKey.get(`${currentYear}-${currentMonth}`);

    const monthly = months.map((month) => {
      const period = periodsByKey.get(`${month.year}-${month.month}`);
      return {
        year: month.year,
        month: month.month,
        label: periodLabel(month.year, month.month),
        expectedCents: period
          ? period.charges.reduce(
              (total, charge) => (charge.waived ? total : total + charge.amountCents),
              0,
            )
          : 0,
        collectedCents: period
          ? period.charges.reduce((total, charge) => total + charge.paidCents, 0)
          : 0,
      };
    });

    // "Previsto" is the sum of the actual quotas, i.e. the per-person share
    // times the members currently in the plan. It follows every membership
    // change (a regeneration re-prices the whole period).
    const expectedThisMonthCents = currentPeriodRow
      ? currentPeriodRow.charges.reduce(
          (total, charge) => (charge.waived ? total : total + charge.amountCents),
          0,
        )
      : 0;

    const outstandingCents = outstandingCharges.reduce(
      (total, charge) => total + Math.max(charge.amountCents - charge.paidCents, 0),
      0,
    );

    const debtorTotals = groupedDebtors
      .map((row) => ({
        userId: row.userId,
        balanceCents: (row._sum.amountCents ?? 0) - (row._sum.paidCents ?? 0),
      }))
      .filter((row) => row.balanceCents > 0)
      .sort((a, b) => b.balanceCents - a.balanceCents)
      .slice(0, 5);

    const debtorUsers = await prisma.user.findMany({
      where: { id: { in: debtorTotals.map((row) => row.userId) } },
      select: { id: true, name: true, email: true },
    });
    const debtorUsersById = new Map(debtorUsers.map((user) => [user.id, user]));

    res.json({
      totals: {
        collectedThisMonthCents: collectedThisMonth._sum.amountCents ?? 0,
        expectedThisMonthCents,
        outstandingCents,
        activeMembers,
        overdueMembers: overdueRows.length,
        pendingReports,
      },
      currentPeriod: currentPeriodRow
        ? serializePeriod(currentPeriodRow, currentPeriodRow.charges)
        : null,
      monthly,
      upcoming: upcoming.map(serializeCharge),
      recentPayments: recentPayments.map(serializePayment),
      topDebtors: debtorTotals.map((row) => ({
        id: row.userId,
        name: debtorUsersById.get(row.userId)?.name ?? "",
        email: debtorUsersById.get(row.userId)?.email ?? "",
        balanceCents: row.balanceCents,
      })),
    });
  }),
);
