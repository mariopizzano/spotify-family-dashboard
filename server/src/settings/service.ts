import type { Settings } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";

export interface SettingsDto {
  id: number;
  planName: string;
  monthlyCostCents: number;
  currency: string;
  billingDay: number;
  dueDay: number;
  debtLeadDays: number;
  reminderBeforeDays: number[];
  reminderAfterDays: number[];
  emailFrom: string;
  emailReplyTo: string | null;
  iban: string | null;
  accountHolder: string | null;
  bankEnabled: boolean;
  cashEnabled: boolean;
  paymentInstructions: string | null;
  locale: string;
  timezone: string;
  registrationOpen: boolean;
  updatedAt: string;
}

function parseDays(value: string): number[] {
  return value
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 90);
}

export function serializeSettings(settings: Settings): SettingsDto {
  return {
    id: settings.id,
    planName: settings.planName,
    monthlyCostCents: settings.monthlyCostCents,
    currency: settings.currency,
    billingDay: settings.billingDay,
    dueDay: settings.dueDay,
    debtLeadDays: settings.debtLeadDays,
    reminderBeforeDays: parseDays(settings.reminderBeforeDays),
    reminderAfterDays: parseDays(settings.reminderAfterDays),
    emailFrom: settings.emailFrom,
    emailReplyTo: settings.emailReplyTo,
    iban: settings.iban,
    accountHolder: settings.accountHolder,
    bankEnabled: settings.bankEnabled,
    cashEnabled: settings.cashEnabled,
    paymentInstructions: settings.paymentInstructions,
    locale: settings.locale,
    timezone: settings.timezone,
    registrationOpen: settings.registrationOpen,
    updatedAt: settings.updatedAt.toISOString(),
  };
}

export async function getSettings(): Promise<Settings> {
  return prisma.settings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      monthlyCostCents: 2099,
      billingDay: 1,
      dueDay: 18,
      debtLeadDays: 3,
      emailFrom: env.MAIL_FROM,
      emailReplyTo: env.MAIL_REPLY_TO ?? null,
      iban: env.PAYMENT_IBAN ?? null,
      accountHolder: env.PAYMENT_HOLDER ?? null,
    },
  });
}

export interface SettingsUpdate {
  planName?: string;
  monthlyCostCents?: number;
  currency?: string;
  billingDay?: number;
  dueDay?: number;
  debtLeadDays?: number;
  reminderBeforeDays?: number[];
  reminderAfterDays?: number[];
  emailFrom?: string;
  emailReplyTo?: string | null;
  iban?: string | null;
  accountHolder?: string | null;
  bankEnabled?: boolean;
  cashEnabled?: boolean;
  paymentInstructions?: string | null;
  locale?: string;
  timezone?: string;
  registrationOpen?: boolean;
}

export async function updateSettings(input: SettingsUpdate): Promise<Settings> {
  await getSettings();
  return prisma.settings.update({
    where: { id: 1 },
    data: {
      ...(input.planName !== undefined ? { planName: input.planName } : {}),
      ...(input.monthlyCostCents !== undefined
        ? { monthlyCostCents: input.monthlyCostCents }
        : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.billingDay !== undefined ? { billingDay: input.billingDay } : {}),
      ...(input.dueDay !== undefined ? { dueDay: input.dueDay } : {}),
      ...(input.debtLeadDays !== undefined ? { debtLeadDays: input.debtLeadDays } : {}),
      ...(input.reminderBeforeDays !== undefined
        ? { reminderBeforeDays: input.reminderBeforeDays.join(",") }
        : {}),
      ...(input.reminderAfterDays !== undefined
        ? { reminderAfterDays: input.reminderAfterDays.join(",") }
        : {}),
      ...(input.emailFrom !== undefined ? { emailFrom: input.emailFrom } : {}),
      ...(input.emailReplyTo !== undefined ? { emailReplyTo: input.emailReplyTo } : {}),
      ...(input.iban !== undefined ? { iban: input.iban } : {}),
      ...(input.accountHolder !== undefined ? { accountHolder: input.accountHolder } : {}),
      ...(input.bankEnabled !== undefined ? { bankEnabled: input.bankEnabled } : {}),
      ...(input.cashEnabled !== undefined ? { cashEnabled: input.cashEnabled } : {}),
      ...(input.paymentInstructions !== undefined
        ? { paymentInstructions: input.paymentInstructions }
        : {}),
      ...(input.locale !== undefined ? { locale: input.locale } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.registrationOpen !== undefined
        ? { registrationOpen: input.registrationOpen }
        : {}),
    },
  });
}
