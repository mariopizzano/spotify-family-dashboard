export const USER_ROLES = ["ADMIN", "MEMBER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["ACTIVE", "INVITED", "SUSPENDED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const PERIOD_STATUSES = ["OPEN", "CLOSED"] as const;
export type PeriodStatus = (typeof PERIOD_STATUSES)[number];

export const CHARGE_STATUSES = ["PENDING", "PARTIAL", "PAID", "WAIVED"] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

export const PAYMENT_METHODS = ["BANK", "CASH", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const REPORT_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REMINDER_KINDS = ["before", "due", "after", "manual"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const EMAIL_TYPES = [
  "INVITE",
  "PASSWORD_RESET",
  "REMINDER",
  "PAYMENT_CONFIRMED",
  "PAYMENT_REJECTED",
  "RECEIPT",
  "TEST",
] as const;
export type EmailType = (typeof EMAIL_TYPES)[number];

export const EMAIL_STATUSES = ["QUEUED", "SENT", "FAILED"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK: "Bonifico",
  CASH: "Contanti",
  OTHER: "Altro",
};

export const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  PENDING: "Da pagare",
  PARTIAL: "Parziale",
  PAID: "Pagato",
  WAIVED: "Azzerato",
};
