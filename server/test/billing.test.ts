import { beforeEach, describe, expect, it } from "vitest";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../src/db";
import { login, testAgent } from "./helpers";
import {
  ADMIN_EMAIL,
  resetDatabase,
  seedAdmin,
  seedMember,
  TEST_PASSWORD,
} from "./setup";

const JAN = { year: 2026, month: 1 } as const;
const FEB = { year: 2026, month: 2 } as const;
const MAR = { year: 2026, month: 3 } as const;

interface ChargeDto {
  id: string;
  userId: string;
  amountCents: number;
  paidCents: number;
  status: string;
  user: { email: string };
}

beforeEach(resetDatabase);

async function adminAgent() {
  // The admin is a plan member too: keep their join date deterministic and first.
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

async function createPeriod(
  agent: ReturnType<typeof testAgent>,
  year: number,
  month: number,
) {
  const response = await agent.post("/api/periods").send({ year, month });
  expect(response.status).toBe(201);
  return response.body.period as { id: string; label: string; dueDate: string };
}

async function getCharges(
  agent: ReturnType<typeof testAgent>,
  periodId: string,
): Promise<ChargeDto[]> {
  const response = await agent.get(`/api/periods/${periodId}`);
  expect(response.status).toBe(200);
  return response.body.period.charges as ChargeDto[];
}

describe("period creation and regeneration", () => {
  it("creates one charge per active member summing exactly to the monthly cost", async () => {
    const agent = await adminAgent();
    const { anna, bruno, carla } = await seedThreeMembers();

    const period = await createPeriod(agent, JAN.year, JAN.month);

    expect(period.label).toBe("Gennaio 2026");
    const dueDate = formatInTimeZone(new Date(period.dueDate), "Europe/Rome", "yyyy-MM-dd");
    expect(dueDate).toBe("2026-01-18");

    const charges = await getCharges(agent, period.id);
    expect(charges).toHaveLength(4);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
    const byUser = new Map(charges.map((charge) => [charge.userId, charge]));
    // Sorted by joinedAt ASC: admin (2024), Anna, Bruno get the extra cent.
    expect(byUser.get(admin.id)?.amountCents).toBe(525);
    expect(byUser.get(anna.id)?.amountCents).toBe(525);
    expect(byUser.get(bruno.id)?.amountCents).toBe(525);
    expect(byUser.get(carla.id)?.amountCents).toBe(524);
    expect(charges.every((charge) => charge.status === "PENDING")).toBe(true);
  });

  it("fills a past period with the members that are active today", async () => {
    const agent = await adminAgent();
    // Both members joined in December: November still gets their quota,
    // because the admin decides which month to bill.
    await seedMember({
      email: "anna@example.test",
      name: "Anna",
      joinedAt: new Date("2026-12-04T09:00:00.000Z"),
    });
    await seedMember({
      email: "bruno@example.test",
      name: "Bruno",
      joinedAt: new Date("2026-12-04T09:05:00.000Z"),
    });

    const period = await createPeriod(agent, 2026, 11);
    const charges = await getCharges(agent, period.id);

    expect(charges).toHaveLength(3);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);
  });

  it("regeneration is idempotent", async () => {
    const agent = await adminAgent();
    await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);
    const before = await getCharges(agent, period.id);

    const first = await agent.post(`/api/periods/${period.id}/generate`);
    const second = await agent.post(`/api/periods/${period.id}/generate`);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const after = await getCharges(agent, period.id);
    expect(after).toHaveLength(before.length);
    expect(
      Object.fromEntries(after.map((charge) => [charge.id, charge.amountCents])),
    ).toEqual(Object.fromEntries(before.map((charge) => [charge.id, charge.amountCents])));

    const secondBody = second.body.period as {
      chargeCount: number;
      charges: Array<{ amountCents: number }>;
    };
    expect(secondBody.chargeCount).toBe(4);
    expect(secondBody.charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(
      2099,
    );
  });

  it("reprices every charge when a member joins, paid ones included", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);
    const janCharges = await getCharges(agent, period.id);
    const annaCharge = janCharges.find((charge) => charge.userId === anna.id)!;
    expect(annaCharge.amountCents).toBe(525);

    // Anna pays more than her quota: 525 allocated, 175 unallocated.
    const payment = await agent.post("/api/payments").send({
      userId: anna.id,
      amountCents: 700,
      paidAt: "2026-01-10",
      method: "BANK",
    });
    expect(payment.status).toBe(201);
    expect(payment.body.unallocatedCents).toBe(175);

    await seedMember({
      email: "dario@example.test",
      name: "Dario",
      joinedAt: new Date("2025-04-01T12:00:00.000Z"),
    });

    const regenerate = await agent.post(`/api/periods/${period.id}/generate`);
    expect(regenerate.status).toBe(200);

    const charges = await getCharges(agent, period.id);
    expect(charges).toHaveLength(5);

    // Every membership change re-splits the whole period: Anna's paid charge
    // drops to the new quota instead of staying frozen at 525.
    const byEmail = new Map(charges.map((charge) => [charge.user.email, charge]));
    expect(byEmail.get("anna@example.test")).toMatchObject({
      id: annaCharge.id,
      amountCents: 420,
      paidCents: 420,
      status: "PAID",
    });
    expect(byEmail.get(ADMIN_EMAIL)?.amountCents).toBe(420);
    expect(byEmail.get("bruno@example.test")?.amountCents).toBe(420);
    expect(byEmail.get("carla@example.test")?.amountCents).toBe(420);
    expect(byEmail.get("dario@example.test")?.amountCents).toBe(419);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);

    // No credit is left behind: the payment shrinks with its allocation.
    const storedPayment = await prisma.payment.findUniqueOrThrow({
      where: { id: payment.body.payment.id },
      include: { allocations: true },
    });
    expect(storedPayment.amountCents).toBe(595);
    expect(storedPayment.allocations).toHaveLength(1);
    expect(storedPayment.allocations[0]?.amountCents).toBe(420);
  });

  it("re-splits the current open period when a member leaves and comes back", async () => {
    const agent = await adminAgent();
    const { carla } = await seedThreeMembers();
    const now = new Date();
    const year = Number(formatInTimeZone(now, "Europe/Rome", "yyyy"));
    const month = Number(formatInTimeZone(now, "Europe/Rome", "MM"));

    const created = await agent.post("/api/periods").send({ year, month });
    let period = created.body.period as { id: string };
    if (created.status === 409) {
      const list = await agent.get("/api/periods");
      period = list.body.periods.find(
        (row: { year: number; month: number }) => row.year === year && row.month === month,
      );
    }
    expect(period?.id).toBeTruthy();

    let charges = await getCharges(agent, period.id);
    expect(charges).toHaveLength(4);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);

    // Suspension is a membership change: the split drops to three people.
    const suspended = await agent.delete(`/api/members/${carla.id}`);
    expect(suspended.status).toBe(204);

    charges = await getCharges(agent, period.id);
    expect(charges).toHaveLength(3);
    expect(charges.some((charge) => charge.userId === carla.id)).toBe(false);
    expect(charges.map((charge) => charge.amountCents).sort((a, b) => b - a)).toEqual([
      700, 700, 699,
    ]);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);

    // Reactivation adds the quota back and re-splits again.
    const reactivated = await agent
      .patch(`/api/members/${carla.id}`)
      .send({ status: "ACTIVE" });
    expect(reactivated.status).toBe(200);

    charges = await getCharges(agent, period.id);
    expect(charges).toHaveLength(4);
    expect(charges.reduce((sum, charge) => sum + charge.amountCents, 0)).toBe(2099);
  });
});

describe("payments and FIFO allocation", () => {
  it("allocates a full payment to the oldest charge first", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    const january = await createPeriod(agent, JAN.year, JAN.month);
    const february = await createPeriod(agent, FEB.year, FEB.month);

    const janCharge = (await getCharges(agent, january.id)).find(
      (charge) => charge.userId === anna.id,
    )!;
    const febCharge = (await getCharges(agent, february.id)).find(
      (charge) => charge.userId === anna.id,
    )!;

    const response = await agent.post("/api/payments").send({
      userId: anna.id,
      amountCents: janCharge.amountCents,
      paidAt: "2026-01-10",
      method: "BANK",
    });

    expect(response.status).toBe(201);
    expect(response.body.unallocatedCents).toBe(0);
    expect(response.body.payment.allocations).toHaveLength(1);
    expect(response.body.payment.allocations[0].chargeId).toBe(janCharge.id);

    const updatedJan = await prisma.charge.findUniqueOrThrow({ where: { id: janCharge.id } });
    const updatedFeb = await prisma.charge.findUniqueOrThrow({ where: { id: febCharge.id } });
    expect(updatedJan.status).toBe("PAID");
    expect(updatedJan.paidCents).toBe(updatedJan.amountCents);
    expect(updatedFeb.status).toBe("PENDING");
    expect(updatedFeb.paidCents).toBe(0);
  });

  it("orders FIFO by billing period, not by creation date or due date", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    // December is created first, November afterwards; November's due date is
    // pushed later on purpose to prove the order follows the period.
    const december = await createPeriod(agent, 2026, 12);
    const november = await createPeriod(agent, 2026, 11);
    const patched = await agent
      .patch(`/api/periods/${november.id}`)
      .send({ dueDate: "2026-12-25" });
    expect(patched.status).toBe(200);

    const novCharge = (await getCharges(agent, november.id)).find(
      (charge) => charge.userId === anna.id,
    )!;
    const decCharge = (await getCharges(agent, december.id)).find(
      (charge) => charge.userId === anna.id,
    )!;

    const response = await agent.post("/api/payments").send({
      userId: anna.id,
      amountCents: novCharge.amountCents + 75,
      paidAt: "2026-12-04",
      method: "BANK",
    });

    expect(response.status).toBe(201);
    expect(response.body.unallocatedCents).toBe(0);
    const allocated = new Map<string, number>(
      response.body.payment.allocations.map(
        (allocation: { chargeId: string; amountCents: number }) => [
          allocation.chargeId,
          allocation.amountCents,
        ],
      ),
    );
    expect(allocated.get(novCharge.id)).toBe(novCharge.amountCents);
    expect(allocated.get(decCharge.id)).toBe(75);
  });

  it("pays the selected period first, then falls back to the oldest ones", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    const january = await createPeriod(agent, JAN.year, JAN.month);
    const february = await createPeriod(agent, FEB.year, FEB.month);

    const janCharge = (await getCharges(agent, january.id)).find(
      (charge) => charge.userId === anna.id,
    )!;
    const febCharge = (await getCharges(agent, february.id)).find(
      (charge) => charge.userId === anna.id,
    )!;

    // The selected (newer) period is paid first; the 100 cents left over go to
    // the oldest unpaid quota instead of being left unallocated.
    const response = await agent.post("/api/payments").send({
      userId: anna.id,
      periodId: february.id,
      amountCents: febCharge.amountCents + 100,
      paidAt: "2026-02-10",
      method: "BANK",
    });

    expect(response.status).toBe(201);
    expect(response.body.unallocatedCents).toBe(0);
    const allocated = new Map<string, number>(
      response.body.payment.allocations.map(
        (allocation: { chargeId: string; amountCents: number }) => [
          allocation.chargeId,
          allocation.amountCents,
        ],
      ),
    );
    expect(allocated.get(febCharge.id)).toBe(febCharge.amountCents);
    expect(allocated.get(janCharge.id)).toBe(100);

    const storedFeb = await prisma.charge.findUniqueOrThrow({ where: { id: febCharge.id } });
    const storedJan = await prisma.charge.findUniqueOrThrow({ where: { id: janCharge.id } });
    expect(storedFeb.status).toBe("PAID");
    expect(storedJan.status).toBe("PARTIAL");
    expect(storedJan.paidCents).toBe(100);
  });

  it("rejects a period that has no quota for the member", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    const january = await createPeriod(agent, JAN.year, JAN.month);

    const response = await agent.post("/api/payments").send({
      userId: anna.id,
      periodId: "not-a-period",
      amountCents: 100,
      paidAt: "2026-01-10",
      method: "BANK",
    });

    expect(response.status).toBe(400);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("marks a partially paid charge as PARTIAL", async () => {
    const agent = await adminAgent();
    const { bruno } = await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);
    const charge = (await getCharges(agent, period.id)).find(
      (item) => item.userId === bruno.id,
    )!;

    const response = await agent.post("/api/payments").send({
      userId: bruno.id,
      amountCents: 100,
      paidAt: "2026-01-10",
      method: "CASH",
    });

    expect(response.status).toBe(201);
    expect(response.body.unallocatedCents).toBe(0);

    const stored = await prisma.charge.findUniqueOrThrow({ where: { id: charge.id } });
    expect(stored.status).toBe("PARTIAL");
    expect(stored.paidCents).toBe(100);
  });

  it("keeps an overpayment as unallocated and marks the charge PAID", async () => {
    const agent = await adminAgent();
    const { carla } = await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);
    const charge = (await getCharges(agent, period.id)).find(
      (item) => item.userId === carla.id,
    )!;
    expect(charge.amountCents).toBe(524);

    const response = await agent.post("/api/payments").send({
      userId: carla.id,
      amountCents: 1000,
      paidAt: "2026-01-10",
      method: "BANK",
    });

    expect(response.status).toBe(201);
    expect(response.body.unallocatedCents).toBe(476);
    expect(response.body.payment.allocations).toHaveLength(1);
    expect(response.body.payment.allocations[0].amountCents).toBe(524);

    const stored = await prisma.charge.findUniqueOrThrow({ where: { id: charge.id } });
    expect(stored.status).toBe("PAID");
    expect(stored.paidCents).toBe(524);
  });

  it("reverses allocations and statuses when a payment is deleted", async () => {
    const agent = await adminAgent();
    const { carla } = await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);
    const charge = (await getCharges(agent, period.id)).find(
      (item) => item.userId === carla.id,
    )!;

    const created = await agent.post("/api/payments").send({
      userId: carla.id,
      amountCents: 1000,
      paidAt: "2026-01-10",
      method: "BANK",
    });
    expect(created.status).toBe(201);
    const paymentId = created.body.payment.id as string;

    const deleted = await agent.delete(`/api/payments/${paymentId}`);
    expect(deleted.status).toBe(204);

    const stored = await prisma.charge.findUniqueOrThrow({ where: { id: charge.id } });
    expect(stored.paidCents).toBe(0);
    expect(stored.status).toBe("PENDING");
    expect(await prisma.paymentAllocation.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
  });
});

describe("payment reports", () => {
  async function submitReport(email: string, amountCents: number): Promise<string> {
    const agent = testAgent();
    await login(agent, email);
    const response = await agent.post("/api/me/reports").send({
      amountCents,
      paidAt: "2026-01-10",
      method: "BANK",
    });
    expect(response.status).toBe(201);
    return response.body.report.id as string;
  }

  it("approving a report creates a payment, allocates it and marks APPROVED", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    await createPeriod(agent, JAN.year, JAN.month);
    const reportId = await submitReport(anna.email, 525);

    const response = await agent.post(`/api/reports/${reportId}/approve`).send({});

    expect(response.status).toBe(200);
    expect(response.body.payment.amountCents).toBe(525);

    const report = await prisma.paymentReport.findUniqueOrThrow({ where: { id: reportId } });
    expect(report.status).toBe("APPROVED");
    expect(report.paymentId).not.toBeNull();
    expect(report.reviewedAt).not.toBeNull();

    const charge = await prisma.charge.findFirstOrThrow({ where: { userId: anna.id } });
    expect(charge.status).toBe("PAID");
    expect(charge.paidCents).toBe(525);

    const duplicate = await agent.post(`/api/reports/${reportId}/approve`).send({});
    expect(duplicate.status).toBe(409);
    expect(await prisma.payment.count()).toBe(1);
  });

  it("rejecting a report stores the admin note and creates no payment", async () => {
    const agent = await adminAgent();
    const { bruno } = await seedThreeMembers();
    await createPeriod(agent, JAN.year, JAN.month);
    const reportId = await submitReport(bruno.email, 700);

    const response = await agent
      .post(`/api/reports/${reportId}/reject`)
      .send({ adminNote: "Bonifico non ricevuto" });

    expect(response.status).toBe(200);
    expect(response.body.report.status).toBe("REJECTED");
    expect(response.body.report.adminNote).toBe("Bonifico non ricevuto");

    expect(await prisma.payment.count()).toBe(0);
    const charge = await prisma.charge.findFirstOrThrow({ where: { userId: bruno.id } });
    expect(charge.status).toBe("PENDING");
    expect(charge.paidCents).toBe(0);

    const duplicate = await agent
      .post(`/api/reports/${reportId}/reject`)
      .send({ adminNote: "again" });
    expect(duplicate.status).toBe(409);
  });
});

describe("period deletion", () => {
  it("refuses to delete a period that has payment allocations", async () => {
    const agent = await adminAgent();
    const { anna } = await seedThreeMembers();
    const period = await createPeriod(agent, JAN.year, JAN.month);

    await agent.post("/api/payments").send({
      userId: anna.id,
      amountCents: 100,
      paidAt: "2026-01-10",
      method: "BANK",
    });

    const response = await agent.delete(`/api/periods/${period.id}`);
    expect(response.status).toBe(409);
    expect(await prisma.billingPeriod.count()).toBe(1);
  });

  it("deletes a period without payments and cascades its charges", async () => {
    const agent = await adminAgent();
    await seedThreeMembers();
    const period = await createPeriod(agent, MAR.year, MAR.month);

    const response = await agent.delete(`/api/periods/${period.id}`);
    expect(response.status).toBe(204);
    expect(await prisma.billingPeriod.count()).toBe(0);
    expect(await prisma.charge.count()).toBe(0);
  });
});

// Sanity check that seeded passwords are usable by the shared helper.
describe("member authentication helper", () => {
  it("logs a seeded member in", async () => {
    const member = await seedMember({ email: "login@example.test" });
    const agent = testAgent();
    const response = await login(agent, member.email, TEST_PASSWORD);
    expect(response.body.user.email).toBe(member.email);
  });
});
