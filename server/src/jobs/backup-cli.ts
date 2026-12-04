import { prisma } from "../db";
import { runBackup } from "./backup";

runBackup()
  .then((result) => {
    console.log(`[backup] ${result.file} (${result.bytes} bytes)`);
  })
  .catch((error) => {
    console.error("[backup] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect().catch(() => undefined);
  });
