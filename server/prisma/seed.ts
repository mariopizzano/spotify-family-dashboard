import { prisma } from "../src/db";
import { env } from "../src/env";
import { hashPassword, randomPassword } from "../src/lib/crypto";
import { getSettings } from "../src/settings/service";

async function seedAdmin(): Promise<void> {
  if (!env.ADMIN_EMAIL) {
    console.log("[seed] ADMIN_EMAIL not set: skipping admin creation");
    return;
  }

  const email = env.ADMIN_EMAIL.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] admin ${email} already exists`);
    return;
  }

  const password = env.ADMIN_PASSWORD ?? randomPassword(16);
  await prisma.user.create({
    data: {
      email,
      name: env.ADMIN_NAME ?? "Admin",
      passwordHash: await hashPassword(password),
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  console.log(`[seed] admin created: ${email}`);
  if (!env.ADMIN_PASSWORD) {
    console.log(`[seed] generated password (change it after login): ${password}`);
  }
}

async function main(): Promise<void> {
  await getSettings();
  await seedAdmin();
}

main()
  .catch((error) => {
    console.error("[seed] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => undefined);
  });
