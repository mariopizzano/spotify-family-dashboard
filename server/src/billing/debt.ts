import { addDaysInZone, startOfLocalDay } from "../lib/dates";

/**
 * Exclusive upper bound for the due dates of charges that already count as debt.
 *
 * A charge with due date `D` starts counting as debt at the beginning of the
 * local day `D - debtLeadDays`. With `debtLeadDays = 3` and a due date on the
 * 18th, the quota counts from the 15th (included).
 *
 * Since due dates are stored at noon, the query bound is the start of the local
 * day after the window, so `dueDate: { lt: cutoff }` selects only charges in
 * debt: on the 15th the cutoff is the start of the 19th, while on the 14th it
 * is the start of the 18th and the 18th-at-noon charge is still excluded.
 */
export function debtDueDateCutoff(
  now: Date,
  debtLeadDays: number,
  timezone: string,
): Date {
  const lead = Math.max(0, Math.trunc(debtLeadDays));
  return startOfLocalDay(addDaysInZone(now, lead + 1, timezone), timezone);
}

/** Whether a charge with this due date already counts as debt. */
export function countsAsDebt(dueDate: Date, cutoff: Date): boolean {
  return dueDate.getTime() < cutoff.getTime();
}
