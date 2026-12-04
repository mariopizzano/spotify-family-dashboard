import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Inbox,
  ReceiptText,
  Send,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  PageHeader,
  ReportBadge,
  Skeleton,
  Spinner,
} from "../../components/ui";
import { formatDate, formatMoney, percent } from "../../lib/format";
import type { Charge } from "../../types";
import { ChargesTable } from "./components/ChargesTable";
import { PaymentInstructionsCard } from "./components/PaymentInstructionsCard";
import { ReportPaymentModal } from "./components/ReportPaymentModal";
import { paymentMethodLabel } from "./components/paymentLabels";
import { useMeSummary } from "./useMeSummary";
import { useUnauthorizedRedirect } from "./useUnauthorizedRedirect";

function HomeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-64 w-full rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    </div>
  );
}

export function MemberHomePage() {
  const { data: summary, isPending, isError, error, refetch } = useMeSummary();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportChargeId, setReportChargeId] = useState<string | null>(null);
  useUnauthorizedRedirect(error);

  if (isPending) {
    return <HomeSkeleton />;
  }

  if (isError || !summary) {
    if (error instanceof ApiError && error.status === 401) {
      return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
          <Spinner className="h-6 w-6" />
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Sessione scaduta, reindirizzamento al login…
          </p>
        </div>
      );
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title="La mia situazione"
          description="Saldo, prossime scadenze e istruzioni di pagamento."
        />
        <ErrorBanner
          message={
            error instanceof ApiError
              ? error.message
              : "Non è stato possibile caricare la tua situazione. Riprova."
          }
        />
        <Button variant="secondary" onClick={() => void refetch()}>
          Riprova
        </Button>
      </div>
    );
  }

  const charges = [...summary.charges].sort(
    (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime(),
  );
  const recentPayments = [...summary.payments]
    .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime())
    .slice(0, 5);
  const pendingReports = summary.reports
    .filter((report) => report.status === "PENDING")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const owes = summary.balanceCents > 0;
  const hasOutstanding = summary.outstandingCents > 0;
  const paidPercent = Math.min(100, percent(summary.totalPaidCents, summary.totalChargedCents));

  const openReport = (charge?: Charge) => {
    setReportChargeId(charge?.id ?? null);
    setReportOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="La mia situazione"
        description={`Ciao ${summary.user.name}, qui trovi il saldo, le quote e i pagamenti del gruppo famiglia.`}
        actions={
          <Link to="/me/history" className="btn btn-secondary">
            Storico completo
          </Link>
        }
      />

      <Card className="overflow-hidden">
        <div
          className="p-5 sm:p-7"
          style={{
            background:
              "linear-gradient(135deg, color-mix(in srgb, var(--brand) 16%, var(--surface)) 0%, var(--surface) 58%)",
          }}
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">{summary.payment.planName}</Badge>
                {owes ? (
                  <Badge tone="warning">
                    <AlertCircle className="h-3 w-3" />
                    Da pagare
                  </Badge>
                ) : (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" />
                    Sei in regola
                  </Badge>
                )}
              </div>

              <p
                className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em]"
                style={{ color: "var(--muted)" }}
              >
                Saldo attuale
              </p>
              <p className="money mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">
                {formatMoney(summary.balanceCents)}
              </p>

              <p className="mt-2 max-w-md text-sm leading-relaxed" style={{ color: "var(--text-soft)" }}>
                {owes
                  ? `Hai ${formatMoney(summary.outstandingCents)} da versare per le quote del gruppo.`
                  : summary.balanceCents < 0
                    ? `Hai un credito di ${formatMoney(Math.abs(summary.balanceCents))} per i prossimi addebiti.`
                    : "Non hai importi da pagare. Grazie!"}
              </p>

              <div className="mt-5 max-w-md">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span style={{ color: "var(--muted)" }}>Pagato sul totale addebitato</span>
                  <span className="font-bold">{paidPercent}%</span>
                </div>
                <div
                  className="mt-1.5 h-2 overflow-hidden rounded-full"
                  role="progressbar"
                  aria-valuenow={paidPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Percentuale pagata"
                  style={{ background: "var(--surface-3)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${paidPercent}%`,
                      background: "var(--brand)",
                      transition: "width 0.3s ease",
                    }}
                  />
                </div>
                <p className="mt-1.5 text-xs" style={{ color: "var(--muted)" }}>
                  {formatMoney(summary.totalPaidCents)} pagati su{" "}
                  {formatMoney(summary.totalChargedCents)}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-2.5 text-sm">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-lg"
                  style={{ background: "var(--surface-2)", color: "var(--brand-strong)" }}
                  aria-hidden="true"
                >
                  <CalendarClock className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: "var(--muted)" }}>
                    Prossima scadenza
                  </p>
                  <p className="font-semibold">
                    {summary.nextDueDate ? formatDate(summary.nextDueDate) : "Nessuna scadenza"}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-2 lg:items-end">
              {hasOutstanding ? (
                <Button size="lg" onClick={() => openReport()}>
                  <Send className="h-4 w-4" />
                  Segnala un pagamento
                </Button>
              ) : (
                <Link to="/me/history" className="btn btn-secondary btn-lg">
                  <ReceiptText className="h-4 w-4" />
                  Vedi le tue quote
                </Link>
              )}
              <p className="text-xs lg:text-right" style={{ color: "var(--muted)" }}>
                La segnalazione verrà verificata dall&apos;amministratore.
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <PaymentInstructionsCard payment={summary.payment} />

        <Card>
          <CardHeader
            title="Le tue quote"
            description="Addebiti mensili del gruppo famiglia."
            action={
              <Link to="/me/history" className="btn btn-ghost btn-sm">
                Vedi tutte
              </Link>
            }
          />
          {charges.length > 0 ? (
            <ChargesTable charges={charges} onReport={openReport} />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="Nessuna quota"
              description="Non ci sono ancora quote da mostrare."
            />
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Ultimi pagamenti"
            description="I pagamenti registrati più di recente."
            action={
              <Link to="/me/history" className="btn btn-ghost btn-sm">
                Tutti
              </Link>
            }
          />
          {recentPayments.length > 0 ? (
            <ul>
              {recentPayments.map((payment) => (
                <li
                  key={payment.id}
                  className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0 sm:px-5"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: "var(--surface-2)", color: "var(--success)" }}
                    aria-hidden="true"
                  >
                    <CreditCard className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="money text-sm font-bold">
                      {formatMoney(payment.amountCents)}
                    </p>
                    <p className="truncate text-xs" style={{ color: "var(--muted)" }}>
                      {formatDate(payment.paidAt)} · {paymentMethodLabel(payment.method)}
                      {payment.reference ? ` · ${payment.reference}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={CreditCard}
              title="Nessun pagamento"
              description="I pagamenti registrati compariranno qui."
            />
          )}
        </Card>

        <Card>
          <CardHeader
            title="Segnalazioni in attesa"
            description="Pagamenti segnalati in attesa di conferma."
            action={
              <Link to="/me/history" className="btn btn-ghost btn-sm">
                Storico
              </Link>
            }
          />
          {pendingReports.length > 0 ? (
            <ul>
              {pendingReports.map((report) => (
                <li
                  key={report.id}
                  className="flex items-start gap-3 border-t px-4 py-3 first:border-t-0 sm:px-5"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: "var(--warning-bg)", color: "var(--warning)" }}
                    aria-hidden="true"
                  >
                    <Inbox className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="money text-sm font-bold">
                        {formatMoney(report.amountCents)}
                      </p>
                      <ReportBadge status={report.status} />
                    </div>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      {formatDate(report.paidAt)} · {paymentMethodLabel(report.method)}
                      {report.charge?.period?.label ? ` · ${report.charge.period.label}` : ""}
                    </p>
                    {report.note ? (
                      <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
                        {report.note}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={Inbox}
              title="Nessuna segnalazione in attesa"
              description="Quando segnali un pagamento lo vedrai qui fino alla conferma."
            />
          )}
        </Card>
      </div>

      <ReportPaymentModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        summary={summary}
        initialChargeId={reportChargeId}
      />
    </div>
  );
}
