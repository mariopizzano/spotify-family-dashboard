import type { ReactNode } from "react";
import { cn } from "../../../lib/cn";

export type StatusDotTone = "success" | "warning" | "danger" | "info" | "neutral";

const DOT_COLORS: Record<StatusDotTone, string> = {
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  info: "var(--info)",
  neutral: "var(--muted)",
};

export function StatusDot({
  tone = "neutral",
  label,
  className,
}: {
  tone?: StatusDotTone;
  label?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", className)}>
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: DOT_COLORS[tone] }}
        aria-hidden="true"
      />
      {label ? <span>{label}</span> : null}
    </span>
  );
}
