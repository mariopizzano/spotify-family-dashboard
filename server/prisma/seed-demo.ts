/**
 * Development/demo seed: five fake members, five monthly periods, payments,
 * reports and email logs so the UI can be explored (and screenshotted) without
 * touching real data.
 *
 *   npm --workspace server run db:seed:demo
 *
 * It also masks the local admin/settings with example values so screenshots do
 * not leak personal information. Never run this against a production database.
 */
import { addDays, subMonths } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../src/db";
import { splitCents } from "../src/lib/money";
import { periodLabel, zonedDateTime } from "../src/lib/dates";
import { getSettings } from "../src/settings/service";
import { randomPassword, hashPassword } from "../src/lib/crypto";

const DEMO_PEOPLE = [
  { name: "Anna Rossi", email: "anna.rossi@example.com" },
  { name: "Luca Bianchi", email: "luca.bianchi@example.com" },
  { name: "Sara Conti", email: "sara.conti@example.com" },
  { name: "Davide Greco", email: "davide.greco@example.com" },
  { name: "Elena Moretti", email: "elena.moretti@example.com" },
];

async function main(): Promise<void> {
  const settings = await getSettings();
  const timezone = settings.timezone;

  await prisma.settings.update({
    where: { id: 1 },
    data: {
      planName: "Spotify Premium Family",
      monthlyCostCents: 2099,
      billingDay: 1,
      dueDay: 18,
      emailFrom: "spotify@example.com",
      emailReplyTo: "admin@example.com",
      iban: "IT00X0000000000000000000000",
      accountHolder: "Mario Rossi",
      paymentInstructions:
        'Inserisci "Quota Spotify" e il tuo nome nella causale del bonifico.',
    },
  });

  let admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        email: "admin@example.com",
        name: "Mario Rossi",
        passwordHash: await hashPassword(randomPassword(16)),
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
  } else {
    admin = await prisma.user.update({
      where: { id: admin.id },
      data: { email: "admin@example.com", name: "Mario Rossi" },
    });
  }

  const joinedAt = subMonths(new Date(), 8);
  const demoPasswordHash = await hashPassword("demo-password-123");
  const members = [];
  for (const person of DEMO_PEOPLE) {
    members.push(
      await prisma.user.upsert({
        where: { email: person.email },
        update: {
          name: person.name,
          status: "ACTIVE",
          passwordHash: demoPasswordHash,
        },
        create: {
          name: person.name,
          email: person.email,
          role: "MEMBER",
          status: "ACTIVE",
          joinedAt,
          passwordHash: demoPasswordHash,
        },
      }),
    );
  }

  // The admin is part of the family plan too, so include their share.
  members.push(admin);

  const now = new Date();
  const months: Array<{ year: number; month: number }> = [];
  for (let offset = 4; offset >= 0; offset -= 1) {
    const date = subMonths(now, offset);
    months.push({
      year: Number(formatInTimeZone(date, timezone, "yyyy")),
      month: Number(formatInTimeZone(date, timezone, "MM")),
    });
  }

  for (const [monthIndex, month] of months.entries()) {
    const dueDate = zonedDateTime(month.year, month.month, 18, 12, 0, timezone);
    const period = await prisma.billingPeriod.upsert({
      where: { year_month: { year: month.year, month: month.month } },
      update: {},
      create: {
        year: month.year,
        month: month.month,
        label: periodLabel(month.year, month.month),
        totalCostCents: 2099,
        dueDate,
        status: monthIndex === months.length - 1 ? "OPEN" : "CLOSED",
      },
    });

    const amounts = splitCents(2099, members.length);
    for (const [index, member] of members.entries()) {
      const amountCents = amounts[index] ?? 0;
      const charge = await prisma.charge.upsert({
        where: { periodId_userId: { periodId: period.id, userId: member.id } },
        update: {},
        create: {
          periodId: period.id,
          userId: member.id,
          amountCents,
          dueDate,
          status: "PENDING",
        },
      });

      const existingAllocation = await prisma.paymentAllocation.findFirst({
        where: { chargeId: charge.id },
      });
      if (existingAllocation) {
        continue;
      }

      // Payment plan: older months are mostly settled, recent ones are not.
      const email = member.email;
      let amountToPay = 0;
      if (monthIndex === 0) {
        amountToPay = amountCents;
      } else if (monthIndex === 1) {
        amountToPay = email === "sara.conti@example.com" ? 200 : amountCents;
      } else if (monthIndex === 2) {
        amountToPay = email === "davide.greco@example.com" ? 0 : amountCents;
      } else if (monthIndex === 3) {
        amountToPay = email === "elena.moretti@example.com" ? 0 : amountCents;
      } else {
        amountToPay = ["anna.rossi@example.com", "luca.bianchi@example.com"].includes(email)
          ? amountCents
          : 0;
      }

      if (amountToPay <= 0) {
        continue;
      }

      const paidAt = addDays(dueDate, monthIndex === 0 ? -4 : monthIndex === 4 ? -2 : 2);
      const method = email === "luca.bianchi@example.com" ? "CASH" : "BANK";
      const payment = await prisma.payment.create({
        data: {
          userId: member.id,
          amountCents: amountToPay,
          paidAt,
          method,
          reference: method === "BANK" ? `Bonifico ${period.label}` : null,
          notes: method === "CASH" ? "Pagato in contanti" : null,
          recordedById: admin.id,
        },
      });

      await prisma.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          chargeId: charge.id,
          amountCents: amountToPay,
        },
      });

      await prisma.charge.update({
        where: { id: charge.id },
        data: {
          paidCents: amountToPay,
          status: amountToPay >= amountCents ? "PAID" : "PARTIAL",
          lastReminderAt: monthIndex >= 3 ? addDays(dueDate, -3) : null,
          reminderCount: monthIndex >= 3 ? 1 : 0,
        },
      });
    }
  }

  const currentPeriod = await prisma.billingPeriod.findFirst({
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: { charges: { include: { user: true } } },
  });

  const davide = members.find((member) => member.email === "davide.greco@example.com");
  const elena = members.find((member) => member.email === "elena.moretti@example.com");

  if (currentPeriod && davide) {
    const charge = currentPeriod.charges.find((item) => item.userId === davide.id);
    const existing = await prisma.paymentReport.findFirst({
      where: { userId: davide.id, status: "PENDING" },
    });
    if (charge && !existing) {
      await prisma.paymentReport.create({
        data: {
          userId: davide.id,
          chargeId: charge.id,
          amountCents: charge.amountCents,
          paidAt: addDays(new Date(), -1),
          method: "CASH",
          note: "Pagato in contanti questa settimana",
          status: "PENDING",
        },
      });
    }
  }

  if (currentPeriod && elena) {
    const charge = currentPeriod.charges.find((item) => item.userId === elena.id);
    const existing = await prisma.paymentReport.findFirst({
      where: { userId: elena.id, status: "REJECTED" },
    });
    if (charge && !existing) {
      await prisma.paymentReport.create({
        data: {
          userId: elena.id,
          chargeId: charge.id,
          amountCents: charge.amountCents,
          paidAt: addDays(new Date(), -6),
          method: "BANK",
          note: "Bonifico inviato",
          status: "REJECTED",
          adminNote: "Bonifico non trovato: controlla la causale.",
          reviewedById: admin.id,
          reviewedAt: addDays(new Date(), -4),
        },
      });
    }
  }

  const emailCount = await prisma.emailLog.count();
  if (emailCount === 0) {
    const [anna, luca, sara, davideUser] = members;
    await prisma.emailLog.createMany({
      data: [
        {
          to: anna!.email,
          userId: anna!.id,
          type: "REMINDER",
          subject: "Promemoria: quota Spotify di Dicembre",
          status: "SENT",
          sentAt: addDays(new Date(), -2),
          meta: JSON.stringify({ kind: "before" }),
        },
        {
          to: luca!.email,
          userId: luca!.id,
          type: "PAYMENT_CONFIRMED",
          subject: "Pagamento confermato",
          status: "SENT",
          sentAt: addDays(new Date(), -3),
          meta: JSON.stringify({ amountCents: 420 }),
        },
        {
          to: sara!.email,
          userId: sara!.id,
          type: "REMINDER",
          subject: "Quota Spotify in ritardo",
          status: "SENT",
          sentAt: addDays(new Date(), -1),
          meta: JSON.stringify({ kind: "after" }),
        },
        {
          to: davideUser!.email,
          userId: davideUser!.id,
          type: "REMINDER",
          subject: "Promemoria di pagamento",
          status: "FAILED",
          error: "Mailbox temporaneamente non disponibile",
          meta: JSON.stringify({ kind: "due" }),
        },
      ],
    });
  }

  console.log("[demo] demo data ready");
  console.log(`[demo] members: ${members.length}, periods: ${months.length}`);
}

main()
  .catch((error) => {
    console.error("[demo] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => undefined);
  });
