import type { Settings, User } from "@prisma/client";
import type { PublicUser } from "../auth/types";
import { toPublicUser } from "../auth/types";
import type {
  ChargeStatus,
  PaymentMethod,
  PeriodStatus,
  ReportStatus,
} from "../lib/constants";

interface PeriodRow {
  id: string;
  year: number;
  month: number;
  label: string;
  totalCostCents: number;
  dueDate: Date;
  status: string;
  notes: string | null;
  createdAt: Date;
}

interface ChargeSummaryRow {
  amountCents: number;
  paidCents: number;
  status: string;
  waived: boolean;
}

export interface ChargeDtoInput {
  id: string;
  periodId: string;
  userId: string;
  amountCents: number;
  paidCents: number;
  dueDate: Date;
  status: string;
  waived: boolean;
  lastReminderAt: Date | null;
  reminderCount: number;
  createdAt: Date;
  period?: {
    id: string;
    label: string;
    year: number;
    month: number;
    dueDate: Date;
  } | null;
  user?: { id: string; name: string; email: string } | null;
}

export interface SerializedCharge {
  id: string;
  periodId: string;
  userId: string;
  amountCents: number;
  paidCents: number;
  dueDate: string;
  status: ChargeStatus;
  waived: boolean;
  lastReminderAt: string | null;
  reminderCount: number;
  createdAt: string;
  period?: {
    id: string;
    label: string;
    year: number;
    month: number;
    dueDate: string;
  };
  user?: { id: string; name: string; email: string };
}

interface AllocationDtoInput {
  id: string;
  paymentId: string;
  chargeId: string;
  amountCents: number;
  charge?: {
    id: string;
    periodId: string;
    period?: { id: string; label: string } | null;
  } | null;
}

export interface PaymentDtoInput {
  id: string;
  userId: string;
  amountCents: number;
  paidAt: Date;
  method: string;
  reference: string | null;
  notes: string | null;
  createdAt: Date;
  user?: { id: string; name: string; email: string } | null;
  recordedBy?: { id: string; name: string } | null;
  allocations?: AllocationDtoInput[];
}

export interface ReportDtoInput {
  id: string;
  userId: string;
  chargeId: string | null;
  amountCents: number;
  paidAt: Date;
  method: string;
  note: string | null;
  status: string;
  adminNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  user?: { id: string; name: string; email: string } | null;
  charge?: {
    id: string;
    periodId: string;
    period?: { id: string; label: string } | null;
  } | null;
}

export function serializePeriod(period: PeriodRow, charges: ChargeSummaryRow[]) {
  const collectedCents = charges.reduce((sum, charge) => sum + charge.paidCents, 0);
  const expectedCents = charges.reduce(
    (sum, charge) => (charge.waived ? sum : sum + charge.amountCents),
    0,
  );
  const paidCount = charges.filter((charge) => charge.status === "PAID").length;
  const pendingCount = charges.filter(
    (charge) => charge.status === "PENDING" || charge.status === "PARTIAL",
  ).length;

  return {
    id: period.id,
    year: period.year,
    month: period.month,
    label: period.label,
    totalCostCents: period.totalCostCents,
    dueDate: period.dueDate.toISOString(),
    status: period.status as PeriodStatus,
    notes: period.notes,
    createdAt: period.createdAt.toISOString(),
    chargeCount: charges.length,
    paidCount,
    pendingCount,
    collectedCents,
    expectedCents,
  };
}

export function serializeCharge(charge: ChargeDtoInput): SerializedCharge {
  return {
    id: charge.id,
    periodId: charge.periodId,
    userId: charge.userId,
    amountCents: charge.amountCents,
    paidCents: charge.paidCents,
    dueDate: charge.dueDate.toISOString(),
    status: charge.status as ChargeStatus,
    waived: charge.waived,
    lastReminderAt: charge.lastReminderAt ? charge.lastReminderAt.toISOString() : null,
    reminderCount: charge.reminderCount,
    createdAt: charge.createdAt.toISOString(),
    ...(charge.period
      ? {
          period: {
            id: charge.period.id,
            label: charge.period.label,
            year: charge.period.year,
            month: charge.period.month,
            dueDate: charge.period.dueDate.toISOString(),
          },
        }
      : {}),
    ...(charge.user
      ? { user: { id: charge.user.id, name: charge.user.name, email: charge.user.email } }
      : {}),
  };
}

export function serializePayment(payment: PaymentDtoInput) {
  return {
    id: payment.id,
    userId: payment.userId,
    ...(payment.user
      ? { user: { id: payment.user.id, name: payment.user.name, email: payment.user.email } }
      : {}),
    amountCents: payment.amountCents,
    paidAt: payment.paidAt.toISOString(),
    method: payment.method as PaymentMethod,
    reference: payment.reference,
    notes: payment.notes,
    ...(payment.recordedBy
      ? { recordedBy: { id: payment.recordedBy.id, name: payment.recordedBy.name } }
      : { recordedBy: null }),
    createdAt: payment.createdAt.toISOString(),
    ...(payment.allocations
      ? {
          allocations: payment.allocations.map((allocation) => ({
            id: allocation.id,
            paymentId: allocation.paymentId,
            chargeId: allocation.chargeId,
            amountCents: allocation.amountCents,
            ...(allocation.charge
              ? {
                  charge: {
                    id: allocation.charge.id,
                    periodId: allocation.charge.periodId,
                    ...(allocation.charge.period
                      ? {
                          period: {
                            id: allocation.charge.period.id,
                            label: allocation.charge.period.label,
                          },
                        }
                      : {}),
                  },
                }
              : {}),
          })),
        }
      : {}),
  };
}

export function serializeReport(report: ReportDtoInput) {
  return {
    id: report.id,
    userId: report.userId,
    ...(report.user
      ? { user: { id: report.user.id, name: report.user.name, email: report.user.email } }
      : {}),
    chargeId: report.chargeId,
    charge: report.charge
      ? {
          id: report.charge.id,
          ...(report.charge.period
            ? { period: { id: report.charge.period.id, label: report.charge.period.label } }
            : {}),
        }
      : null,
    amountCents: report.amountCents,
    paidAt: report.paidAt.toISOString(),
    method: report.method as PaymentMethod,
    note: report.note,
    status: report.status as ReportStatus,
    adminNote: report.adminNote,
    reviewedAt: report.reviewedAt ? report.reviewedAt.toISOString() : null,
    createdAt: report.createdAt.toISOString(),
  };
}

export function serializeUser(user: User): PublicUser {
  return toPublicUser(user);
}

export function paymentInfoFromSettings(settings: Settings) {
  return {
    planName: settings.planName,
    currency: settings.currency,
    iban: settings.iban,
    accountHolder: settings.accountHolder,
    bankEnabled: settings.bankEnabled,
    cashEnabled: settings.cashEnabled,
    paymentInstructions: settings.paymentInstructions,
  };
}
