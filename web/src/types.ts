export type Role = "ADMIN" | "MEMBER";
export type UserStatus = "ACTIVE" | "INVITED" | "SUSPENDED";
export type PeriodStatus = "OPEN" | "CLOSED";
export type ChargeStatus = "PENDING" | "PARTIAL" | "PAID" | "WAIVED";
export type PaymentMethod = "BANK" | "CASH" | "OTHER";
export type ReportStatus = "PENDING" | "APPROVED" | "REJECTED";
export type EmailStatus = "QUEUED" | "SENT" | "FAILED";
export type EmailType =
  | "INVITE"
  | "PASSWORD_RESET"
  | "REMINDER"
  | "PAYMENT_CONFIRMED"
  | "PAYMENT_REJECTED"
  | "RECEIPT"
  | "TEST";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  spotifyName: string | null;
  joinedAt: string;
  createdAt?: string;
}

export interface Member extends User {
  balanceCents: number;
  chargedCents: number;
  paidCents: number;
  openCharges: number;
  lastPaymentAt: string | null;
}

export interface Settings {
  id: number;
  planName: string;
  monthlyCostCents: number;
  currency: string;
  billingDay: number;
  dueDay: number;
  debtLeadDays: number;
  reminderBeforeDays: number[];
  reminderAfterDays: number[];
  emailFrom: string;
  emailReplyTo: string | null;
  iban: string | null;
  accountHolder: string | null;
  bankEnabled: boolean;
  cashEnabled: boolean;
  paymentInstructions: string | null;
  locale: string;
  timezone: string;
  registrationOpen: boolean;
  updatedAt: string;
}

export interface RegistrationInfo {
  open: boolean;
  planName: string;
}

export interface PaymentInfoPublic {
  planName: string;
  currency: string;
  iban: string | null;
  accountHolder: string | null;
  bankEnabled: boolean;
  cashEnabled: boolean;
  paymentInstructions: string | null;
}

export interface Period {
  id: string;
  year: number;
  month: number;
  label: string;
  totalCostCents: number;
  dueDate: string;
  status: PeriodStatus;
  notes: string | null;
  createdAt: string;
  chargeCount: number;
  paidCount: number;
  pendingCount: number;
  collectedCents: number;
  expectedCents: number;
}

export interface Charge {
  id: string;
  periodId: string;
  userId: string;
  amountCents: number;
  paidCents: number;
  dueDate: string;
  status: ChargeStatus;
  waived: boolean;
  lastReminderAt: string | null;
  reminderCount: number;
  createdAt: string;
  period?: {
    id: string;
    label: string;
    year: number;
    month: number;
    dueDate: string;
  };
  user?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface PeriodDetail extends Period {
  charges: Charge[];
}

export interface PaymentAllocation {
  id: string;
  paymentId: string;
  chargeId: string;
  amountCents: number;
  charge?: {
    id: string;
    periodId: string;
    period?: { id: string; label: string };
  };
}

export interface Payment {
  id: string;
  userId: string;
  user?: { id: string; name: string; email: string };
  amountCents: number;
  paidAt: string;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  recordedBy?: { id: string; name: string } | null;
  createdAt: string;
  allocations?: PaymentAllocation[];
}

export interface PaymentReport {
  id: string;
  userId: string;
  user?: { id: string; name: string; email: string };
  chargeId: string | null;
  charge?: { id: string; period?: { id: string; label: string } } | null;
  amountCents: number;
  paidAt: string;
  method: PaymentMethod;
  note: string | null;
  status: ReportStatus;
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface EmailLogEntry {
  id: string;
  userId: string | null;
  user?: { id: string; name: string; email: string } | null;
  to: string;
  type: EmailType;
  subject: string;
  status: EmailStatus;
  error: string | null;
  meta: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface DashboardData {
  totals: {
    collectedThisMonthCents: number;
    expectedThisMonthCents: number;
    outstandingCents: number;
    activeMembers: number;
    overdueMembers: number;
    pendingReports: number;
  };
  currentPeriod: Period | null;
  monthly: Array<{
    year: number;
    month: number;
    label: string;
    expectedCents: number;
    collectedCents: number;
  }>;
  upcoming: Charge[];
  recentPayments: Payment[];
  topDebtors: Array<{
    id: string;
    name: string;
    email: string;
    balanceCents: number;
  }>;
}

export interface MeSummary {
  user: User;
  balanceCents: number;
  outstandingCents: number;
  totalChargedCents: number;
  totalPaidCents: number;
  nextDueDate: string | null;
  charges: Charge[];
  payments: Payment[];
  reports: PaymentReport[];
  payment: PaymentInfoPublic;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
