/**
 * Mail module - transport and templates (implemented in `mail/`).
 *
 * This file defines the interface used by the rest of the application:
 * authentication (invite/reset), billing (payment confirmations) and the
 * scheduled jobs (reminders). The implementation lives in `mail/service.ts`.
 */

import { Prisma, type Settings } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import { localDayKey } from "../lib/dates";
import { getSettings } from "../settings/service";
import { isMailConfigured, sendRawMail } from "./mailer";
import {
  inviteEmail,
  passwordResetEmail,
  paymentConfirmedEmail,
  paymentRejectedEmail,
  reminderEmail,
  testEmail,
  type EmailContent,
} from "./templates";

export interface MailRecipient {
  id?: string | null;
  name: string;
  email: string;
}

export interface MailResult {
  ok: boolean;
  error?: string;
  logId?: string;
}

export interface ReminderChargeInfo {
  id: string;
  amountCents: number;
  paidCents: number;
  dueDate: Date;
  status: string;
  period: {
    id: string;
    label: string;
    year: number;
    month: number;
    dueDate: Date;
  };
}

export interface ReminderSettingsInfo {
  planName: string;
  currency: string;
  iban: string | null;
  accountHolder: string | null;
  bankEnabled: boolean;
  cashEnabled: boolean;
  paymentInstructions: string | null;
  timezone: string;
}

export type ReminderKind = "before" | "due" | "after" | "manual";

export interface PaymentInfo {
  amountCents: number;
  paidAt: Date;
  method: string;
  reference?: string | null;
  notes?: string | null;
}

export interface ReportInfo {
  amountCents: number;
  paidAt: Date;
  method: string;
  note?: string | null;
  adminNote?: string | null;
}

interface DeliverOptions {
  to: string;
  type: string;
  subject: string;
  html: string;
  text: string;
  from: string;
  replyTo: string | null;
  userId?: string | null;
  meta: Record<string, unknown>;
  dedupeKey?: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function senderFrom(settings: Settings): string {
  return settings.emailFrom?.trim() || env.MAIL_FROM;
}

function replyToFrom(settings: Settings): string | null {
  return settings.emailReplyTo?.trim() || env.MAIL_REPLY_TO || null;
}

/**
 * Persist an EmailLog row and attempt delivery.
 *
 * - A duplicate `dedupeKey` short-circuits: the existing log id is returned and
 *   nothing is sent.
 * - Missing SMTP configuration marks the row FAILED.
 * - This function never throws.
 */
async function deliver(options: DeliverOptions): Promise<MailResult> {
  let logId: string | undefined;

  try {
    if (options.dedupeKey) {
      const existing = await prisma.emailLog.findUnique({
        where: { dedupeKey: options.dedupeKey },
        select: { id: true },
      });
      if (existing) {
        return { ok: true, logId: existing.id };
      }
    }

    let log: { id: string };
    try {
      log = await prisma.emailLog.create({
        data: {
          to: options.to,
          type: options.type,
          subject: options.subject,
          userId: options.userId ?? null,
          status: "QUEUED",
          meta: JSON.stringify(options.meta),
          dedupeKey: options.dedupeKey ?? null,
        },
        select: { id: true },
      });
    } catch (error) {
      // Another request may have won the dedupe race: treat it as already sent.
      if (options.dedupeKey && isUniqueViolation(error)) {
        const existing = await prisma.emailLog.findUnique({
          where: { dedupeKey: options.dedupeKey },
          select: { id: true },
        });
        if (existing) {
          return { ok: true, logId: existing.id };
        }
      }
      throw error;
    }

    logId = log.id;

    if (!isMailConfigured()) {
      const error = "SMTP non configurato: imposta SMTP_HOST, SMTP_USER e SMTP_PASS.";
      await prisma.emailLog.update({
        where: { id: log.id },
        data: { status: "FAILED", error },
      });
      return { ok: false, error, logId };
    }

    const result = await sendRawMail({
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      from: options.from,
      replyTo: options.replyTo,
    });

    if (!result.ok) {
      const error = result.error ?? "Invio email non riuscito";
      await prisma.emailLog.update({
        where: { id: log.id },
        data: { status: "FAILED", error },
      });
      return { ok: false, error, logId };
    }

    await prisma.emailLog.update({
      where: { id: log.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        error: null,
        meta: JSON.stringify({
          ...options.meta,
          messageId: result.messageId ?? null,
        }),
      },
    });

    return { ok: true, logId };
  } catch (error) {
    const message = errorMessage(error);
    console.error("[mail] unable to deliver email:", message);
    return { ok: false, error: message, logId };
  }
}

/** Wrap a send so settings/DB/template failures never reach the caller. */
async function guarded(run: () => Promise<MailResult>): Promise<MailResult> {
  try {
    return await run();
  } catch (error) {
    const message = errorMessage(error);
    console.error("[mail] unexpected send failure:", message);
    return { ok: false, error: message };
  }
}

function deliverContent(
  content: EmailContent,
  options: Omit<DeliverOptions, "subject" | "html" | "text">,
): Promise<MailResult> {
  return deliver({
    ...options,
    subject: content.subject,
    html: content.html,
    text: content.text,
  });
}

export async function sendInviteEmail(
  user: MailRecipient,
  link: string,
): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = inviteEmail({
      name: user.name,
      link,
      planName: settings.planName,
    });

    return deliverContent(content, {
      to: user.email,
      userId: user.id ?? null,
      type: "INVITE",
      meta: { planName: settings.planName },
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}

export async function sendPasswordResetEmail(
  user: MailRecipient,
  link: string,
): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = passwordResetEmail({
      name: user.name,
      link,
      planName: settings.planName,
    });

    return deliverContent(content, {
      to: user.email,
      userId: user.id ?? null,
      type: "PASSWORD_RESET",
      meta: { planName: settings.planName },
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}

export async function sendReminderEmail(args: {
  user: MailRecipient;
  charge: ReminderChargeInfo;
  settings: ReminderSettingsInfo;
  kind: ReminderKind;
  balanceCents: number;
  appUrl: string;
  /** Optional caller-provided key; computed from charge/kind/day when omitted. */
  dedupeKey?: string;
}): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = reminderEmail({
      user: args.user,
      charge: args.charge,
      settings: args.settings,
      kind: args.kind,
      balanceCents: args.balanceCents,
      appUrl: args.appUrl,
    });

    const dedupeKey =
      args.dedupeKey ??
      (args.kind === "manual"
        ? undefined
        : `reminder:${args.charge.id}:${args.kind}:${localDayKey(
            new Date(),
            args.settings.timezone,
          )}`);

    return deliverContent(content, {
      to: args.user.email,
      userId: args.user.id ?? null,
      type: "REMINDER",
      meta: {
        kind: args.kind,
        chargeId: args.charge.id,
        periodId: args.charge.period.id,
        periodLabel: args.charge.period.label,
        amountCents: args.charge.amountCents,
        paidCents: args.charge.paidCents,
        balanceCents: args.balanceCents,
      },
      dedupeKey,
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}

export async function sendPaymentConfirmedEmail(args: {
  user: MailRecipient;
  payment: PaymentInfo;
  settings: ReminderSettingsInfo;
  appUrl: string;
  periodLabel?: string | null;
}): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = paymentConfirmedEmail({
      user: args.user,
      payment: args.payment,
      settings: args.settings,
      appUrl: args.appUrl,
      periodLabel: args.periodLabel,
    });

    return deliverContent(content, {
      to: args.user.email,
      userId: args.user.id ?? null,
      type: "PAYMENT_CONFIRMED",
      meta: {
        amountCents: args.payment.amountCents,
        paidAt: args.payment.paidAt.toISOString(),
        method: args.payment.method,
        periodLabel: args.periodLabel ?? null,
      },
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}

export async function sendPaymentRejectedEmail(args: {
  user: MailRecipient;
  report: ReportInfo;
  settings: ReminderSettingsInfo;
  appUrl: string;
}): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = paymentRejectedEmail({
      user: args.user,
      report: args.report,
      settings: args.settings,
      appUrl: args.appUrl,
    });

    return deliverContent(content, {
      to: args.user.email,
      userId: args.user.id ?? null,
      type: "PAYMENT_REJECTED",
      meta: {
        amountCents: args.report.amountCents,
        paidAt: args.report.paidAt.toISOString(),
        method: args.report.method,
      },
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}

export async function sendTestEmail(to: string): Promise<MailResult> {
  return guarded(async () => {
    const settings = await getSettings();
    const content = testEmail({
      planName: settings.planName,
      to,
      sentAt: new Date(),
      timezone: settings.timezone,
    });

    return deliverContent(content, {
      to,
      userId: null,
      type: "TEST",
      meta: { planName: settings.planName },
      from: senderFrom(settings),
      replyTo: replyToFrom(settings),
    });
  });
}
