import { ApiError, buildQuery } from "../../api/client";
import type { EmailType, PaymentMethod } from "../../types";

export const MONTH_NAMES = [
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
] as const;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK: "Bonifico",
  CASH: "Contanti",
  OTHER: "Altro",
};

export const EMAIL_TYPE_LABELS: Record<EmailType, string> = {
  INVITE: "Invito",
  PASSWORD_RESET: "Reset password",
  REMINDER: "Sollecito",
  PAYMENT_CONFIRMED: "Pagamento confermato",
  PAYMENT_REJECTED: "Pagamento rifiutato",
  RECEIPT: "Ricevuta",
  TEST: "Email di test",
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Si è verificato un errore. Riprova.";
}

/**
 * Parses an Italian euro input (e.g. "12,50", "1.234,56", "12.50") into euro
 * cents. Returns null when the value is empty or not a valid amount.
 */
export function parseEuroToCents(value: string): number | null {
  const cleaned = value.trim().replace(/€/g, "").replace(/\s/g, "");
  if (!cleaned) {
    return null;
  }

  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }
  return Math.round(amount * 100);
}

export function centsToEuroInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Parses a comma separated list of day offsets (e.g. "3, 7, 14").
 */
export function parseDaysList(value: string): number[] | null {
  const cleaned = value.trim();
  if (!cleaned) {
    return [];
  }

  const parts = cleaned
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const days: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return null;
    }
    const day = Number(part);
    if (!Number.isInteger(day) || day < 0 || day > 90) {
      return null;
    }
    if (!days.includes(day)) {
      days.push(day);
    }
  }
  return days.sort((a, b) => a - b);
}

export function formatDaysList(days: number[]): string {
  return days.join(", ");
}

export function paymentsExportUrl(filters: {
  userId?: string;
  from?: string;
  to?: string;
  method?: string;
}): string {
  return `/api/payments/export.csv${buildQuery(filters)}`;
}
