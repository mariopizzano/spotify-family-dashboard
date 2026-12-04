import { beforeEach, describe, expect, it } from "vitest";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../src/db";
import { login, testAgent } from "./helpers";
import { ADMIN_EMAIL, resetDatabase, seedAdmin, seedMember } from "./setup";

const TIMEZONE = "Europe/Rome";

beforeEach(resetDatabase);

async function adminAgent() {
  await seedAdmin({ joinedAt: new Date("2024-01-01T12:00:00.000Z") });
  const agent = testAgent();
  await login(agent, ADMIN_EMAIL);
  return agent;
}

async function seedThreeMembers() {
  const anna = await seedMember({
    email: "anna@example.test",
    name: "Anna",
    joinedAt: new Date("2025-01-01T12:00:00.000Z"),
  });
  const bruno = await seedMember({
    email: "bruno@example.test",
    name: "Bruno",
    joinedAt: new Date("2025-02-01T12:00:00.000Z"),
  });
  const carla = await seedMember({
    email: "carla@example.test",
    name: "Carla",
    joinedAt: new Date("2025-03-01T12:00:00.000Z"),
  });
  return { anna, bruno, carla };
}

describe("GET /api/dashboard", () => {
  it("returns totals, the current period, a 12-month series and sorted debtors", async () => {
    const agent = await adminAgent();
    const { anna, bruno } = await seedThreeMembers();

    const now = new Date();
    const year = Number(formatInTimeZone(now, TIMEZONE, "yyyy"));
    const month = Number(formatInTimeZone(now, TIMEZONE, "MM"));

    // Make the current month count as debt regardless of today's date: with a
    // 28-day lead the window always starts before the current due date.
    const settingsResponse = await agent
      .put("/api/settings")
      .send({ debtLeadDays: 28 });
    expect(settingsResponse.status).toBe(200);

    const periodResponse = await agent.post("/api/periods").send({ year, month });
    expect(periodResponse.status).toBe(201);
    const periodId = periodResponse.body.period.id as string;

    const payment = await agent.post("/api/payments").send({
      userId: anna.id,
      amountCents: 525,
      paidAt: now.toISOString(),
      method: "BANK",
    });
    expect(payment.status).toBe(201);

    await prisma.paymentReport.create({
      data: {
        userId: bruno.id,
        amountCents: 700,
        paidAt: now,
        method: "BANK",
        status: "PENDING",
      },
    });

    const response = await agent.get("/api/dashboard");

    expect(response.status).toBe(200);
    const body = response.body;

    expect(body.totals.activeMembers).toBe(4);
    expect(body.totals.expectedThisMonthCents).toBe(2099);
    expect(body.totals.collectedThisMonthCents).toBe(525);
    expect(body.totals.outstandingCents).toBe(2099 - 525);
    expect(body.totals.pendingReports).toBe(1);

    expect(body.currentPeriod).not.toBeNull();
    expect(body.currentPeriod.id).toBe(periodId);
    expect(body.currentPeriod.year).toBe(year);
    expect(body.currentPeriod.month).toBe(month);
    expect(body.currentPeriod.chargeCount).toBe(4);
    expect(body.currentPeriod.paidCount).toBe(1);
    expect(body.currentPeriod.pendingCount).toBe(3);
    expect(body.currentPeriod.expectedCents).toBe(2099);
    expect(body.currentPeriod.collectedCents).toBe(525);

    expect(body.monthly).toHaveLength(12);
    expect(body.monthly[11]).toMatchObject({
      year,
      month,
      expectedCents: 2099,
      collectedCents: 525,
    });
    expect(body.monthly.slice(0, 11).every((entry: { expectedCents: number }) => entry.expectedCents === 0)).toBe(true);

    const debtors = body.topDebtors.map(
      (debtor: { name: string; balanceCents: number }) => [debtor.name, debtor.balanceCents],
    );
    expect(debtors).toHaveLength(3);
    expect(debtors).toEqual(
      expect.arrayContaining([
        ["Test Admin", 525],
        ["Bruno", 525],
        ["Carla", 524],
      ]),
    );

    expect(body.upcoming).toHaveLength(3);
    expect(body.recentPayments).toHaveLength(1);
    expect(body.recentPayments[0].userId).toBe(anna.id);
  });

  it("returns an empty dashboard when nothing exists", async () => {
    const agent = await adminAgent();

    const response = await agent.get("/api/dashboard");

    expect(response.status).toBe(200);
    expect(response.body.totals).toMatchObject({
      collectedThisMonthCents: 0,
      expectedThisMonthCents: 0,
      outstandingCents: 0,
      activeMembers: 1,
      pendingReports: 0,
    });
    expect(response.body.currentPeriod).toBeNull();
    expect(response.body.monthly).toHaveLength(12);
    expect(response.body.topDebtors).toEqual([]);
    expect(response.body.upcoming).toEqual([]);
    expect(response.body.recentPayments).toEqual([]);
  });
});
