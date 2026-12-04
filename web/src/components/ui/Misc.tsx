import { Loader2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { initials } from "../../lib/format";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin", className)} aria-hidden="true" />;
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p
            className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em]"
            style={{ color: "var(--brand-strong)" }}
          >
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: "neutral" | "brand" | "warning" | "danger" | "success" | "info";
}) {
  const toneColor: Record<string, string> = {
    neutral: "var(--text)",
    brand: "var(--brand-strong)",
    warning: "var(--warning)",
    danger: "var(--danger)",
    success: "var(--success)",
    info: "var(--info)",
  };

  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p
          className="text-[11px] font-bold uppercase tracking-[0.12em]"
          style={{ color: "var(--muted)" }}
        >
          {label}
        </p>
        {Icon ? (
          <span
            className="flex h-9 w-9 items-center justify-center rounded-xl"
            style={{
              background: "var(--surface-2)",
              color: toneColor[tone] ?? "var(--text)",
            }}
          >
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      <p
        className="money mt-2 text-2xl font-extrabold tracking-tight sm:text-[26px]"
        style={{ color: toneColor[tone] ?? "var(--text)" }}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {Icon ? (
        <span
          className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
          style={{ background: "var(--surface-2)", color: "var(--muted)" }}
        >
          <Icon className="h-6 w-6" />
        </span>
      ) : null}
      <h3 className="text-sm font-bold">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-sm" style={{ color: "var(--muted)" }}>
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const dimensions = size === "sm" ? "h-8 w-8 text-xs" : size === "lg" ? "h-12 w-12 text-base" : "h-10 w-10 text-sm";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold",
        dimensions,
      )}
      style={{
        background: "color-mix(in srgb, var(--brand) 16%, var(--surface-2))",
        color: "var(--brand-strong)",
        border: "1px solid color-mix(in srgb, var(--brand) 28%, transparent)",
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function ErrorBanner({ message }: { message: ReactNode }) {
  return (
    <div
      className="rounded-xl px-4 py-3 text-sm"
      style={{
        background: "var(--danger-bg)",
        border: "1px solid var(--danger-border)",
        color: "var(--danger)",
      }}
      role="alert"
    >
      {message}
    </div>
  );
}
