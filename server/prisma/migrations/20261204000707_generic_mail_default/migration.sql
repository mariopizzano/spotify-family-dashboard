-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Settings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "planName" TEXT NOT NULL DEFAULT 'Spotify Premium Family',
    "monthlyCostCents" INTEGER NOT NULL DEFAULT 2099,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "billingDay" INTEGER NOT NULL DEFAULT 1,
    "dueDay" INTEGER NOT NULL DEFAULT 18,
    "reminderBeforeDays" TEXT NOT NULL DEFAULT '3',
    "reminderAfterDays" TEXT NOT NULL DEFAULT '3,7',
    "emailFrom" TEXT NOT NULL DEFAULT 'spotify@example.com',
    "emailReplyTo" TEXT,
    "iban" TEXT,
    "accountHolder" TEXT,
    "bankEnabled" BOOLEAN NOT NULL DEFAULT true,
    "cashEnabled" BOOLEAN NOT NULL DEFAULT true,
    "paymentInstructions" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'it',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Rome',
    "registrationOpen" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Settings" ("accountHolder", "bankEnabled", "billingDay", "cashEnabled", "currency", "dueDay", "emailFrom", "emailReplyTo", "iban", "id", "locale", "monthlyCostCents", "paymentInstructions", "planName", "registrationOpen", "reminderAfterDays", "reminderBeforeDays", "timezone", "updatedAt") SELECT "accountHolder", "bankEnabled", "billingDay", "cashEnabled", "currency", "dueDay", "emailFrom", "emailReplyTo", "iban", "id", "locale", "monthlyCostCents", "paymentInstructions", "planName", "registrationOpen", "reminderAfterDays", "reminderBeforeDays", "timezone", "updatedAt" FROM "Settings";
DROP TABLE "Settings";
ALTER TABLE "new_Settings" RENAME TO "Settings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
