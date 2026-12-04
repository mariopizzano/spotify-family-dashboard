import { hash } from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "../src/db";

/** Shared password used by seeded users (kept short-lived: bcrypt cost 4). */
export const TEST_PASSWORD = "test-password-123";

export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.test";

export type SeedStatus = "ACTIVE" | "INVITED" | "SUSPENDED";
export type SeedRole = "ADMIN" | "MEMBER";

export interface SeedUserInput {
  email: string;
  name?: string;
  role?: SeedRole;
  status?: SeedStatus;
  password?: string;
  joinedAt?: Date;
  spotifyName?: string | null;
}

/**
 * Wipe every table in dependency order and restore the singleton settings row.
 * Called by each integration test file before every test.
 */
export async function resetDatabase(): Promise<void> {
  await prisma.$transaction([
    prisma.paymentAllocation.deleteMany(),
    prisma.paymentReport.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.emailLog.deleteMany(),
    prisma.charge.deleteMany(),
    prisma.billingPeriod.deleteMany(),
    prisma.authToken.deleteMany(),
    prisma.session.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.user.deleteMany(),
    prisma.settings.deleteMany(),
  ]);

  await prisma.settings.create({
    data: {
      id: 1,
      monthlyCostCents: 2099,
      billingDay: 1,
      dueDay: 18,
      reminderBeforeDays: "3",
      reminderAfterDays: "3,7",
      emailFrom: process.env.MAIL_FROM ?? "no-reply@example.test",
      timezone: "Europe/Rome",
    },
  });
}

/** Create a user with a valid bcrypt hash. */
export async function seedUser(input: SeedUserInput): Promise<User> {
  const fallbackName = input.email.split("@")[0] ?? "user";

  return prisma.user.create({
    data: {
      email: input.email.toLowerCase(),
      name: input.name ?? fallbackName,
      role: input.role ?? "MEMBER",
      status: input.status ?? "ACTIVE",
      passwordHash: await hash(input.password ?? TEST_PASSWORD, 4),
      joinedAt: input.joinedAt ?? new Date("2025-01-01T12:00:00.000Z"),
      spotifyName: input.spotifyName ?? null,
    },
  });
}

export function seedAdmin(input: Partial<SeedUserInput> = {}): Promise<User> {
  return seedUser({
    email: ADMIN_EMAIL,
    name: "Test Admin",
    role: "ADMIN",
    status: "ACTIVE",
    ...input,
  });
}

export function seedMember(
  input: Partial<SeedUserInput> & { email: string },
): Promise<User> {
  return seedUser({
    name: input.email.split("@")[0],
    role: "MEMBER",
    status: "ACTIVE",
    ...input,
  });
}
