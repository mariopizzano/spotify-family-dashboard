import type { Prisma, Settings } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import type { ChargeStatus } from "../lib/constants";
import { notFound } from "../lib/http";
import { sendReminderEmail, type ReminderSettingsInfo } from "../mail/service";
import { getSettings } from "../settings/service";

type DbClient = Prisma.TransactionClient | typeof prisma;

/** Express 5 types params as string | string[] in some setups. */
export function routeParam(value: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? "") : value;
}

/** Derived charge status from its amount, paid amount and waived flag. */
export function chargeStatusFor(
  amountCents: number,
  paidCents: number,
  waived: boolean,
): ChargeStatus {
  if (waived) {
    return "WAIVED";
  }
  if (paidCents <= 0) {
    return "PENDING";
  }
  if (paidCents >= amountCents) {
    return "PAID";
  }
  return "PARTIAL";
}

export interface AllocationSummary {
  chargeId: string;
  amountCents: number;
}

/**
 * Allocates a payment FIFO to the member's oldest unpaid charges.
 * Must be called inside the same transaction that creates the payment.
 */
export async function allocatePaymentFifo(
  client: DbClient,
  input: { paymentId: string; userId: string; amountCents: number },
): Promise<{ allocations: AllocationSummary[]; unallocatedCents: number }> {
  let remaining = input.amountCents;
  const allocations: AllocationSummary[] = [];

  // "Oldest" is the billing period, not the row creation date: a period for a
  // past month created today is still paid before the current month.
  const charges = await client.charge.findMany({
    where: {
      userId: input.userId,
      waived: false,
      status: { in: ["PENDING", "PARTIAL"] },
    },
    orderBy: [
      { period: { year: "asc" } },
      { period: { month: "asc" } },
      { dueDate: "asc" },
      { createdAt: "asc" },
    ],
  });

  for (const charge of charges) {
    if (remaining <= 0) {
      break;
    }

    const owed = Math.max(charge.amountCents - charge.paidCents, 0);
    if (owed <= 0) {
      continue;
    }

    const amountCents = Math.min(owed, remaining);
    const paidCents = charge.paidCents + amountCents;

    await client.charge.update({
      where: { id: charge.id },
      data: {
        paidCents,
        status: chargeStatusFor(charge.amountCents, paidCents, charge.waived),
      },
    });

    await client.paymentAllocation.create({
      data: {
        paymentId: input.paymentId,
        chargeId: charge.id,
        amountCents,
      },
    });

    allocations.push({ chargeId: charge.id, amountCents });
    remaining -= amountCents;
  }

  return { allocations, unallocatedCents: remaining };
}

/** Reverses allocations of a payment and recomputes the affected charges. */
export async function reversePaymentAllocations(
  client: DbClient,
  paymentId: string,
  allocations: AllocationSummary[],
): Promise<void> {
  for (const allocation of allocations) {
    const charge = await client.charge.findUnique({ where: { id: allocation.chargeId } });
    if (!charge) {
      continue;
    }

    const paidCents = Math.max(charge.paidCents - allocation.amountCents, 0);
    await client.charge.update({
      where: { id: charge.id },
      data: {
        paidCents,
        status: chargeStatusFor(charge.amountCents, paidCents, charge.waived),
      },
    });
  }

  await client.paymentAllocation.deleteMany({ where: { paymentId } });
}

/** Shared Prisma include for payment DTOs (user, recorder, allocations+period). */
export const paymentInclude = {
  user: { select: { id: true, name: true, email: true } },
  recordedBy: { select: { id: true, name: true } },
  allocations: { include: { charge: { include: { period: true } } } },
} satisfies Prisma.PaymentInclude;

/** Maps settings to the shape expected by the mail templates. */
export function toReminderSettings(settings: Settings): ReminderSettingsInfo {
  return {
    planName: settings.planName,
    currency: settings.currency,
    iban: settings.iban,
    accountHolder: settings.accountHolder,
    bankEnabled: settings.bankEnabled,
    cashEnabled: settings.cashEnabled,
    paymentInstructions: settings.paymentInstructions,
    timezone: settings.timezone,
  };
}

interface ChargeAmounts {
  amountCents: number;
  paidCents: number;
  waived: boolean;
}

export function balanceFromCharges(charges: ChargeAmounts[]): number {
  return charges.reduce(
    (total, charge) => (charge.waived ? total : total + charge.amountCents - charge.paidCents),
    0,
  );
}

export function outstandingFromCharges(charges: ChargeAmounts[]): number {
  return charges.reduce(
    (total, charge) =>
      charge.waived ? total : total + Math.max(charge.amountCents - charge.paidCents, 0),
    0,
  );
}

/** Sends a single manual reminder for a charge and updates its counters. */
export async function sendManualReminder(chargeId: string): Promise<boolean> {
  const charge = await prisma.charge.findUnique({
    where: { id: chargeId },
    include: { user: true, period: true },
  });
  if (!charge) {
    throw notFound("Addebito non trovato");
  }
  if (charge.waived || charge.status === "PAID") {
    return false;
  }

  const settings = await getSettings();
  const grouped = await prisma.charge.groupBy({
    by: ["userId"],
    where: { userId: charge.userId, waived: false },
    _sum: { amountCents: true, paidCents: true },
  });
  const totals = grouped[0]?._sum;
  const balanceCents = (totals?.amountCents ?? 0) - (totals?.paidCents ?? 0);

  const result = await sendReminderEmail({
    user: { id: charge.user.id, name: charge.user.name, email: charge.user.email },
    charge: {
      id: charge.id,
      amountCents: charge.amountCents,
      paidCents: charge.paidCents,
      dueDate: charge.dueDate,
      status: charge.status,
      period: {
        id: charge.period.id,
        label: charge.period.label,
        year: charge.period.year,
        month: charge.period.month,
        dueDate: charge.period.dueDate,
      },
    },
    settings: toReminderSettings(settings),
    kind: "manual",
    balanceCents,
    appUrl: env.APP_URL,
  }).catch((error: unknown) => {
    console.error("[billing] manual reminder failed", error);
    return { ok: false };
  });

  if (!result.ok) {
    return false;
  }

  await prisma.charge.update({
    where: { id: charge.id },
    data: { reminderCount: { increment: 1 }, lastReminderAt: new Date() },
  });
  return true;
}
