import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { env } from "../env";
import { formatInTimeZone } from "date-fns-tz";
import { addDaysInZone, localDayKey } from "../lib/dates";
import { serializeSettings, getSettings } from "../settings/service";
import {
  sendReminderEmail,
  type MailResult,
  type ReminderKind,
} from "../mail/service";
import { ensureCurrentPeriod } from "../billing/periods";
import { toReminderSettings } from "../billing/service";

type ScheduledReminderKind = Exclude<ReminderKind, "manual">;

interface ChargeWithRelations {
  id: string;
  userId: string;
  amountCents: number;
  paidCents: number;
  dueDate: Date;
  status: string;
  user: { id: string; name: string; email: string };
  period: {
    id: string;
    label: string;
    year: number;
    month: number;
    dueDate: Date;
  };
}

function reminderKindFor(
  dueDate: Date,
  todayKey: string,
  timezone: string,
  beforeDays: number[],
  afterDays: number[],
): ScheduledReminderKind | null {
  if (localDayKey(dueDate, timezone) === todayKey) {
    return "due";
  }
  for (const days of beforeDays) {
    if (localDayKey(addDaysInZone(dueDate, -days, timezone), timezone) === todayKey) {
      return "before";
    }
  }
  for (const days of afterDays) {
    if (localDayKey(addDaysInZone(dueDate, days, timezone), timezone) === todayKey) {
      return "after";
    }
  }
  return null;
}

/**
 * Persists the dedupe key on the mail log written by the mail module.
 * Falls back to creating a marker row when the transport does not expose a log id.
 */
async function recordReminderDedupe(
  result: MailResult,
  charge: ChargeWithRelations,
  dedupeKey: string,
  subject: string,
): Promise<void> {
  if (result.logId) {
    try {
      await prisma.emailLog.update({
        where: { id: result.logId },
        data: { dedupeKey },
      });
      return;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return;
      }
      console.error("[jobs] unable to tag reminder log", error);
    }
  }

  try {
    await prisma.emailLog.create({
      data: {
        userId: charge.userId,
        to: charge.user.email,
        type: "REMINDER",
        subject,
        status: "SENT",
        sentAt: new Date(),
        dedupeKey,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return;
    }
    console.error("[jobs] unable to record reminder dedupe", error);
  }
}

/** Daily reminder job. Never throws: errors are logged and swallowed. */
export async function runDailyReminders(): Promise<void> {
  try {
    const settings = await getSettings();
    const timezone = settings.timezone;
    const now = new Date();
    const todayKey = localDayKey(now, timezone);
    const localDay = Number(formatInTimeZone(now, timezone, "d"));

    if (localDay >= settings.billingDay) {
      try {
        await ensureCurrentPeriod(settings);
      } catch (error) {
        console.error("[jobs] unable to ensure current period", error);
      }
    }

    const settingsDto = serializeSettings(settings);
    const charges = (await prisma.charge.findMany({
      where: { waived: false, status: { in: ["PENDING", "PARTIAL"] } },
      include: {
        user: { select: { id: true, name: true, email: true } },
        period: true,
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    })) as ChargeWithRelations[];

    if (charges.length === 0) {
      return;
    }

    const grouped = await prisma.charge.groupBy({
      by: ["userId"],
      where: { waived: false },
      _sum: { amountCents: true, paidCents: true },
    });
    const balanceByUser = new Map(
      grouped.map((row) => [
        row.userId,
        (row._sum.amountCents ?? 0) - (row._sum.paidCents ?? 0),
      ]),
    );

    let sent = 0;
    let failed = 0;

    for (const charge of charges) {
      const kind = reminderKindFor(
        charge.dueDate,
        todayKey,
        timezone,
        settingsDto.reminderBeforeDays,
        settingsDto.reminderAfterDays,
      );
      if (!kind) {
        continue;
      }

      const dedupeKey = `reminder:${charge.id}:${kind}:${todayKey}`;
      const existing = await prisma.emailLog.findUnique({ where: { dedupeKey } });
      if (existing) {
        continue;
      }

      const subject = `Promemoria pagamento ${charge.period.label}`;
      try {
        const result = await sendReminderEmail({
          user: charge.user,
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
          kind,
          balanceCents: balanceByUser.get(charge.userId) ?? 0,
          appUrl: env.APP_URL,
        });

        if (!result.ok) {
          failed += 1;
          continue;
        }

        await recordReminderDedupe(result, charge, dedupeKey, subject);
        await prisma.charge.update({
          where: { id: charge.id },
          data: { reminderCount: { increment: 1 }, lastReminderAt: new Date() },
        });
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error(`[jobs] reminder failed for charge ${charge.id}`, error);
      }
    }

    console.log(`[jobs] daily reminders: ${sent} sent, ${failed} failed`);
  } catch (error) {
    console.error("[jobs] daily reminders failed", error);
  }
}
