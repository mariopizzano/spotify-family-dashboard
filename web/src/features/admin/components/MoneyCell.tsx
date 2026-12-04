import { cn } from "../../../lib/cn";
import { formatMoney } from "../../../lib/format";

/**
 * Renders a euro-cents amount with tabular figures. When `highlightDebt` is
 * true, positive amounts (money owed) are shown in red.
 */
export function MoneyCell({
  cents,
  className,
  highlightDebt = false,
  muted = false,
}: {
  cents: number;
  className?: string;
  highlightDebt?: boolean;
  muted?: boolean;
}) {
  const color =
    highlightDebt && cents > 0
      ? "var(--danger)"
      : muted
        ? "var(--muted)"
        : undefined;

  return (
    <span
      className={cn("money font-semibold", className)}
      style={color ? { color } : undefined}
    >
      {formatMoney(cents)}
    </span>
  );
}
