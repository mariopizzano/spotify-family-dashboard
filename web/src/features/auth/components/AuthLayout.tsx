import { Music2 } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "../../../components/ui";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10 sm:px-6">
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(720px 380px at 50% -12%, color-mix(in srgb, var(--brand) 18%, transparent), transparent 70%)",
        }}
      />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{
              background: "var(--brand)",
              color: "var(--brand-contrast)",
              boxShadow: "0 18px 40px -18px color-mix(in srgb, var(--brand) 80%, transparent)",
            }}
            aria-hidden="true"
          >
            <Music2 className="h-6 w-6" />
          </span>
          <p className="mt-3 text-base font-extrabold tracking-tight">Spotify Family</p>
        </div>

        <Card className="overflow-hidden">
          <div className="p-6 sm:p-8">
            {eyebrow ? (
              <p
                className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em]"
                style={{ color: "var(--brand-strong)" }}
              >
                {eyebrow}
              </p>
            ) : null}
            <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
            {subtitle ? (
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                {subtitle}
              </p>
            ) : null}
            <div className="mt-6">{children}</div>
          </div>
        </Card>

        {footer ? (
          <div
            className="mt-5 text-center text-xs leading-relaxed"
            style={{ color: "var(--muted)" }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
