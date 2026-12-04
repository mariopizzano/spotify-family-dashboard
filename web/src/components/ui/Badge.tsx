import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import type { ChargeStatus, EmailStatus, PeriodStatus, ReportStatus, UserStatus } from "../../types";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "brand";

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return <span className={cn("badge", `badge-${tone}`, className)}>{children}</span>;
}

const chargeMap: Record<ChargeStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Da pagare", tone: "warning" },
  PARTIAL: { label: "Parziale", tone: "info" },
  PAID: { label: "Pagato", tone: "success" },
  WAIVED: { label: "Azzerato", tone: "neutral" },
};

export function ChargeBadge({ status }: { status: ChargeStatus }) {
  const entry = chargeMap[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const userMap: Record<UserStatus, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Attivo", tone: "success" },
  INVITED: { label: "Invitato", tone: "info" },
  SUSPENDED: { label: "Sospeso", tone: "neutral" },
};

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const entry = userMap[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const periodMap: Record<PeriodStatus, { label: string; tone: BadgeTone }> = {
  OPEN: { label: "Aperto", tone: "info" },
  CLOSED: { label: "Chiuso", tone: "neutral" },
};

export function PeriodBadge({ status }: { status: PeriodStatus }) {
  const entry = periodMap[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const reportMap: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "Da verificare", tone: "warning" },
  APPROVED: { label: "Approvato", tone: "success" },
  REJECTED: { label: "Rifiutato", tone: "danger" },
};

export function ReportBadge({ status }: { status: ReportStatus }) {
  const entry = reportMap[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const emailMap: Record<EmailStatus, { label: string; tone: BadgeTone }> = {
  QUEUED: { label: "In coda", tone: "info" },
  SENT: { label: "Inviata", tone: "success" },
  FAILED: { label: "Errore", tone: "danger" },
};

export function EmailStatusBadge({ status }: { status: EmailStatus }) {
  const entry = emailMap[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}
