import { schedule, type ScheduledTask } from "node-cron";
import { getSettings } from "../settings/service";
import { ensureCurrentPeriod } from "../billing/periods";
import { runBackup } from "./backup";
import { runDailyReminders } from "./reminders";

let tasks: ScheduledTask[] = [];
let started = false;

async function bootstrap(): Promise<void> {
  // Best-effort: make sure this month's period exists, but do not email anyone
  // immediately on boot.
  try {
    const settings = await getSettings();
    await ensureCurrentPeriod(settings);
  } catch (error) {
    console.error("[jobs] initial period check failed", error);
  }

  if (!started) {
    return;
  }

  try {
    const settings = await getSettings();
    const timezone = settings.timezone;

    if (!started) {
      return;
    }

    tasks.push(
      schedule(
        "0 8 * * *",
        () => {
          void runDailyReminders();
        },
        { timezone, name: "daily-reminders", noOverlap: true },
      ),
    );

    tasks.push(
      schedule(
        "0 3 * * *",
        () => {
          void runBackup().catch((error) => {
            console.error("[jobs] nightly backup failed", error);
          });
        },
        { timezone, name: "nightly-backup", noOverlap: true },
      ),
    );
  } catch (error) {
    console.error("[jobs] unable to start scheduler", error);
  }
}

export function startScheduler(): void {
  if (started) {
    return;
  }
  started = true;
  void bootstrap();
}

export function stopScheduler(): void {
  started = false;
  const pending = tasks;
  tasks = [];
  for (const task of pending) {
    try {
      void task.stop();
    } catch (error) {
      console.error("[jobs] unable to stop scheduled task", error);
    }
  }
}
