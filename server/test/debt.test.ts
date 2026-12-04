import { beforeEach, describe, expect, it } from "vitest";
import { formatInTimeZone } from "date-fns-tz";
import { countsAsDebt, debtDueDateCutoff } from "../src/billing/debt";
import { zonedDateTime } from "../src/lib/dates";
import { login, testAgent } from "./helpers";
import { ADMIN_EMAIL, resetDatabase, seedAdmin, seedMember, TEST_PASSWORD } from "./setup";

const TIMEZONE = "Europe/Rome";

function rome(year: number, month: number, day: number, hour = 12): Date {
  return zonedDateTime(year, month, day, hour, 0, TIMEZONE);
}

beforeEach(resetDatabase);

describe("debt window", () => {
  const dueDate = rome(2026, 12, 18);

  it("does not count a quota before the lead window", () => {
    const cutoff = debtDueDateCutoff(rome(2026, 12, 14), 3, TIMEZONE);
    expect(countsAsDebt(dueDate, cutoff)).toBe(false);
  });

  it("counts from the day dueDate minus debtLeadDays", () => {
    for (const day of [15, 16, 17, 18, 19]) {
      const cutoff = debtDueDateCutoff(rome(2026, 12, day), 3, TIMEZONE);
      expect(countsAsDebt(dueDate, cutoff)).toBe(true);
    }
  });

  it("switches at the start of the local day", () => {
    const beforeMidnight = debtDueDateCutoff(rome(2026, 12, 14, 23), 3, TIMEZONE);
    expect(countsAsDebt(dueDate, beforeMidnight)).toBe(false);

    const midnight = debtDueDateCutoff(rome(2026, 12, 15, 0), 3, TIMEZONE);
    expect(countsAsDebt(dueDate, midnight)).toBe(true);
  });

  it("with a lead of 0 counts only from the due day", () => {
    const dayBefore = debtDueDateCutoff(rome(2026, 12, 17), 0, TIMEZONE);
    expect(countsAsDebt(dueDate, dayBefore)).toBe(false);

    const onDueDay = debtDueDateCutoff(rome(2026, 12, 18), 0, TIMEZONE);
    expect(countsAsDebt(dueDate, onDueDay)).toBe(true);
  });
});

describe("member balance and the debt window", () => {
  it("keeps a future quota out of the balance while the period is already visible", async () => {
    await seedAdmin({ joinedAt: new Date("2024-01-01T12:00:00.000Z") });
    const member = await seedMember({
      email: "anna@example.test",
      name: "Anna",
      joinedAt: new Date("2025-01-01T12:00:00.000Z"),
    });

    const agent = testAgent();
    await login(agent, ADMIN_EMAIL);

    const now = new Date();
    const year = Number(formatInTimeZone(now, TIMEZONE, "yyyy"));
    const month = Number(formatInTimeZone(now, TIMEZONE, "MM"));
    const previous =
      month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
    const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };

    const pastResponse = await agent.post("/api/periods").send(previous);
    const futureResponse = await agent.post("/api/periods").send(next);
    expect(pastResponse.status).toBe(201);
    expect(futureResponse.status).toBe(201);

    // The future period exists right away, with a quota for every active member.
    const futureDetail = await agent.get(`/api/periods/${futureResponse.body.period.id}`);
    expect(futureDetail.status).toBe(200);
    const futureCharge = (
      futureDetail.body.period.charges as Array<{ userId: string; amountCents: number }>
    ).find((charge) => charge.userId === member.id);
    expect(futureCharge).toBeDefined();

    const pastDetail = await agent.get(`/api/periods/${pastResponse.body.period.id}`);
    const pastCharge = (
      pastDetail.body.period.charges as Array<{ userId: string; amountCents: number }>
    ).find((charge) => charge.userId === member.id);
    expect(pastCharge).toBeDefined();

    const members = await agent.get("/api/members");
    const row = (
      members.body.members as Array<{
        id: string;
        balanceCents: number;
        chargedCents: number;
      }>
    ).find((entry) => entry.id === member.id);
    expect(row).toBeDefined();
    // Charged includes both quotas, but only the past one is due now.
    expect(row!.chargedCents).toBe(pastCharge!.amountCents + futureCharge!.amountCents);
    expect(row!.balanceCents).toBe(pastCharge!.amountCents);

    // The member sees the same balance on their own dashboard.
    const memberAgent = testAgent();
    await login(memberAgent, member.email, TEST_PASSWORD);
    const summary = await memberAgent.get("/api/me/summary");
    expect(summary.status).toBe(200);
    expect(summary.body.balanceCents).toBe(pastCharge!.amountCents);
    expect(summary.body.outstandingCents).toBe(pastCharge!.amountCents);
  });
});
