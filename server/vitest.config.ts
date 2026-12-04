import path from "node:path";
import { defineConfig } from "vitest/config";

// Vitest is always started from the server workspace (npm --workspace server),
// so `process.cwd()` is `server/`.
const serverDir = process.cwd();
const databaseFile = path.resolve(serverDir, "test", ".tmp", "test.db");
const databaseUrl = `file:${databaseFile.replace(/\\/g, "/")}`;

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["test/**/*.test.ts"],
    // Tests share a single SQLite file: never run files or tests concurrently.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 20_000,
    hookTimeout: 20_000,
    globalSetup: "./test/global-setup.ts",
    setupFiles: ["./test/setup.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      APP_URL: "http://localhost:3000",
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_NAME: "Test Admin",
      ADMIN_PASSWORD: "admin-test-password",
      MAIL_FROM: "no-reply@example.test",
      // Explicitly disable SMTP so no real email can ever be sent from tests,
      // even though server/.env contains development credentials.
      SMTP_HOST: "",
      SMTP_USER: "",
      SMTP_PASS: "",
      TZ: "Europe/Rome",
    },
  },
});
