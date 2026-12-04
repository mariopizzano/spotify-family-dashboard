import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { prisma } from "../db";
import { env } from "../env";

const gzip = promisify(zlib.gzip);

export interface BackupResult {
  file: string;
  bytes: number;
}

/**
 * Creates a consistent SQLite snapshot with `VACUUM INTO`, compresses it and
 * enforces the retention policy. Safe to run while the app is serving.
 */
export async function runBackup(): Promise<BackupResult> {
  const directory = path.resolve(process.cwd(), env.BACKUP_DIR);
  fs.mkdirSync(directory, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rawPath = path.join(directory, `app-${stamp}.db`);
  const escaped = rawPath.replace(/'/g, "''");

  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}'`);

  const compressed = await gzip(fs.readFileSync(rawPath));
  const finalPath = `${rawPath}.gz`;
  fs.writeFileSync(finalPath, compressed);
  fs.unlinkSync(rawPath);

  const files = fs
    .readdirSync(directory)
    .filter((name) => name.startsWith("app-") && name.endsWith(".gz"))
    .map((name) => ({
      name,
      mtime: fs.statSync(path.join(directory, name)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const stale of files.slice(env.BACKUP_KEEP)) {
    fs.unlinkSync(path.join(directory, stale.name));
  }

  return { file: finalPath, bytes: fs.statSync(finalPath).size };
}
