import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../src/db";
import { app, testAgent } from "./helpers";
import { resetDatabase } from "./setup";

const REGISTER_PASSWORD = "register-password-123";

async function setRegistrationOpen(open: boolean): Promise<void> {
  await prisma.settings.update({ where: { id: 1 }, data: { registrationOpen: open } });
}

async function createCurrentOpenPeriod() {
  const settings = await prisma.settings.findUniqueOrThrow({ where: { id: 1 } });
  const now = new Date();
  const year = Number(formatInTimeZone(now, settings.timezone, "yyyy"));
  const month = Number(formatInTimeZone(now, settings.timezone, "MM"));

  return prisma.billingPeriod.create({
    data: {
      year,
      month,
      label: `Test ${month}/${year}`,
      totalCostCents: settings.monthlyCostCents,
      dueDate: now,
      status: "OPEN",
    },
  });
}

beforeEach(resetDatabase);

describe("self-registration", () => {
  it("is closed by default and refuses to create an account", async () => {
    const status = await request(app).get("/api/auth/registration");
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({ open: false });

    const response = await request(app).post("/api/auth/register").send({
      name: "Mario Rossi",
      email: "mario@example.test",
      password: REGISTER_PASSWORD,
    });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(await prisma.user.count()).toBe(0);
  });

  it("creates an ACTIVE member, starts a session and blocks duplicate emails", async () => {
    await setRegistrationOpen(true);

    const status = await request(app).get("/api/auth/registration");
    expect(status.body.open).toBe(true);

    const agent = testAgent();
    const response = await agent.post("/api/auth/register").send({
      name: "Anna Rossi",
      email: "Anna.Rossi@Example.Test",
      password: REGISTER_PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: "Anna Rossi",
      email: "anna.rossi@example.test",
      role: "MEMBER",
      status: "ACTIVE",
    });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("anna.rossi@example.test");

    const duplicate = await request(app).post("/api/auth/register").send({
      name: "Anna Rossi",
      email: "anna.rossi@example.test",
      password: REGISTER_PASSWORD,
    });
    expect(duplicate.status).toBe(409);

    const login = await testAgent().post("/api/auth/login").send({
      email: "anna.rossi@example.test",
      password: REGISTER_PASSWORD,
    });
    expect(login.status).toBe(200);
  });

  it("adds the new member to the current open period", async () => {
    await setRegistrationOpen(true);
    const period = await createCurrentOpenPeriod();

    const response = await request(app).post("/api/auth/register").send({
      name: "Luca Bianchi",
      email: "luca@example.test",
      password: REGISTER_PASSWORD,
    });
    expect(response.status).toBe(201);

    const charges = await prisma.charge.findMany({ where: { periodId: period.id } });
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({
      userId: response.body.user.id,
      amountCents: 2099,
      status: "PENDING",
    });
  });

  it("closes immediately after the admin disables it", async () => {
    await setRegistrationOpen(true);
    await setRegistrationOpen(false);

    const response = await request(app).post("/api/auth/register").send({
      name: "Sara Conti",
      email: "sara@example.test",
      password: REGISTER_PASSWORD,
    });
    expect(response.status).toBe(403);
  });
});
