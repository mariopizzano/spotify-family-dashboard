import { addDays } from "date-fns";
import { it } from "date-fns/locale";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

const MONTHS_IT = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
];

export const DEFAULT_TIMEZONE = "Europe/Rome";

export function nowInZone(timezone = DEFAULT_TIMEZONE): Date {
  return toZonedTime(new Date(), timezone);
}

export function localDayKey(date: Date, timezone = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd");
}

export function formatDateIt(date: Date | string, timezone = DEFAULT_TIMEZONE): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(value, timezone, "d MMMM yyyy", { locale: it });
}

export function formatDateShort(date: Date | string, timezone = DEFAULT_TIMEZONE): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(value, timezone, "dd/MM/yyyy");
}

export function formatDateTimeIt(date: Date | string, timezone = DEFAULT_TIMEZONE): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(value, timezone, "dd/MM/yyyy HH:mm");
}

export function monthNameIt(month: number): string {
  return MONTHS_IT[month - 1] ?? String(month);
}

export function periodLabel(year: number, month: number): string {
  return `${monthNameIt(month)} ${year}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Local wall-clock time in `timezone`, converted to a UTC instant. */
export function zonedDateTime(
  year: number,
  month: number,
  day: number,
  hour = 12,
  minute = 0,
  timezone = DEFAULT_TIMEZONE,
): Date {
  const safeDay = Math.min(day, daysInMonth(year, month));
  const wallClock = `${year}-${String(month).padStart(2, "0")}-${String(safeDay).padStart(
    2,
    "0",
  )}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
  return fromZonedTime(wallClock, timezone);
}

export function startOfLocalDay(date: Date, timezone = DEFAULT_TIMEZONE): Date {
  const key = formatInTimeZone(date, timezone, "yyyy-MM-dd");
  return fromZonedTime(`${key}T00:00:00`, timezone);
}

export function addDaysInZone(date: Date, days: number, timezone = DEFAULT_TIMEZONE): Date {
  const key = formatInTimeZone(date, timezone, "yyyy-MM-dd'T'HH:mm:ss");
  // Shift the wall-clock components as if they were UTC, then read them back
  // with `toISOString`. Formatting with `format()` would use the *system*
  // timezone and silently move the result by the local UTC offset.
  const shifted = addDays(new Date(`${key}Z`), days);
  return fromZonedTime(shifted.toISOString().slice(0, 19), timezone);
}

export function startOfMonthInZone(date: Date, timezone = DEFAULT_TIMEZONE): Date {
  const key = formatInTimeZone(date, timezone, "yyyy-MM");
  return fromZonedTime(`${key}-01T00:00:00`, timezone);
}

export function endOfMonthInZone(date: Date, timezone = DEFAULT_TIMEZONE): Date {
  const key = formatInTimeZone(date, timezone, "yyyy-MM");
  const [year, month] = key.split("-").map(Number);
  return fromZonedTime(
    `${key}-${String(daysInMonth(year!, month!)).padStart(2, "0")}T23:59:59`,
    timezone,
  );
}

export function isoDayBounds(date: Date, timezone = DEFAULT_TIMEZONE): { start: Date; end: Date } {
  const start = startOfLocalDay(date, timezone);
  return { start, end: addDaysInZone(start, 1, timezone) };
}

export function toIsoDate(date: Date): string {
  return date.toISOString();
}

export function parseIsoDate(value: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid date");
  }
  return parsed;
}
