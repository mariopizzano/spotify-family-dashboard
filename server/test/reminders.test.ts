import { beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/db";
import { toReminderSettings } from "../src/billing/service";
import { sendReminderEmail } from "../src/mail/service";
import { isMailConfigured } from "../src/mail/mailer";
import { getSettings } from "../src/settings/service";
import { localDayKey, zonedDateTime } from "../src/lib/dates";
import { resetDatabase, seedMember } from "./setup";

beforeEach(resetDatabase);

async function seedCharge(email: string) {
  const user = await seedMember({ email });
  const settings = await getSettings();
  const dueDate = zonedDateTime(2026, 1, 18, 12, 0, settings.timezone);
  const period = await prisma.billingPeriod.create({
    data: {
      year: 2026,
      month: 1,
      label: "Gennaio 2026",
      totalCostCents: 2099,
      dueDate,
      status: "OPEN",
    },
  });
  const charge = await prisma.charge.create({
    data: {
      periodId: period.id,
      userId: user.id,
      amountCents: 700,
      dueDate,
      status: "PENDING",
    },
  });

  return {
    user,
    settings,
    charge,
    period,
    args: {
      user: { id: user.id, name: user.name, email: user.email },
      charge: {
        id: charge.id,
        amountCents: charge.amountCents,
        paidCents: charge.paidCents,
        dueDate: charge.dueDate,
        status: charge.status,
        period: {
          id: period.id,
          label: period.label,
          year: period.year,
          month: period.month,
          dueDate: period.dueDate,
        },
      },
      settings: toReminderSettings(settings),
      kind: "due" as const,
      balanceCents: 700,
      appUrl: "http://localhost:3000",
    },
  };
}

describe("mail dedupe via EmailLog.dedupeKey", () => {
  it("never uses a real SMTP transport in the test environment", () => {
    expect(isMailConfigured()).toBe(false);
  });

  it("returns the existing log and writes a single row for an explicit dedupe key", async () => {
    const { charge, args } = await seedCharge("reminder@example.test");
    const dedupeKey = `reminder:${charge.id}:due:2026-01-18`;

    // Without SMTP the first send is marked FAILED but still creates the log.
    const first = await sendReminderEmail({ ...args, dedupeKey });
    expect(first.ok).toBe(false);
    expect(first.logId).toBeTruthy();

    const second = await sendReminderEmail({ ...args, dedupeKey });
    expect(second.ok).toBe(true);
    expect(second.logId).toBe(first.logId);

    const logs = await prisma.emailLog.findMany({ where: { dedupeKey } });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.status).toBe("FAILED");
    expect(await prisma.emailLog.count()).toBe(1);
  });

  it("computes a stable dedupe key for scheduled reminders when none is provided", async () => {
    const { charge, args, settings } = await seedCharge("auto@example.test");
    const expectedKey = `reminder:${charge.id}:due:${localDayKey(new Date(), settings.timezone)}`;

    const first = await sendReminderEmail(args);
    const second = await sendReminderEmail(args);

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(true);
    expect(second.logId).toBe(first.logId);

    const logs = await prisma.emailLog.findMany({ where: { dedupeKey: expectedKey } });
    expect(logs).toHaveLength(1);
  });

  it("enforces dedupeKey uniqueness at the database level", async () => {
    const { args } = await seedCharge("unique@example.test");
    const key = "reminder:manual-uniqueness-test";

    await prisma.emailLog.create({
      data: { to: args.user.email, type: "REMINDER", subject: "one", dedupeKey: key },
    });

    await expect(
      prisma.emailLog.create({
        data: { to: args.user.email, type: "REMINDER", subject: "two", dedupeKey: key },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  });
});
