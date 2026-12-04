/**
 * All monetary values are integer euro cents. Never use floats for money.
 */

export function splitCents(totalCents: number, parts: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error("totalCents must be a non-negative integer");
  }
  if (!Number.isInteger(parts) || parts <= 0) {
    return [];
  }
  const base = Math.floor(totalCents / parts);
  const remainder = totalCents - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function roundCents(value: number): number {
  return Math.round(value);
}

export function eurosToCents(value: number | string): number {
  const numeric = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  if (!Number.isFinite(numeric)) {
    throw new Error("Invalid euro amount");
  }
  return Math.round(numeric * 100);
}

export function centsToEuros(cents: number): number {
  return Math.round(cents) / 100;
}

export function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

const euroFormatter = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
});

export function formatCents(cents: number): string {
  return euroFormatter.format(centsToEuros(cents));
}

export function formatCentsPlain(cents: number): string {
  return centsToEuros(cents).toFixed(2).replace(".", ",");
}
