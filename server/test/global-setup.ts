import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpDir = path.join(serverDir, "test", ".tmp");
const databaseFile = path.join(tmpDir, "test.db");
const databaseUrl = `file:${databaseFile.replace(/\\/g, "/")}`;

/** Create a fresh test database by applying the Prisma migrations. */
export async function setup(): Promise<void> {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  execSync("npx prisma migrate deploy", {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
    shell: true,
  });
}

/** Remove the temporary database (and its journal files) after the run. */
export async function teardown(): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      return;
    } catch {
      // Windows may still hold a handle briefly after the worker exits.
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}
