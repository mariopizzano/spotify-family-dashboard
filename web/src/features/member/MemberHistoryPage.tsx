import {
  CheckCircle2,
  Inbox,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Skeleton,
  Spinner,
  StatCard,
} from "../../components/ui";
import { cn } from "../../lib/cn";
import { formatMoney } from "../../lib/format";
import { ChargesTable } from "./components/ChargesTable";
import { PaymentsTable } from "./components/PaymentsTable";
import { ReportsTable } from "./components/ReportsTable";
import { useMeSummary } from "./useMeSummary";
import { useUnauthorizedRedirect } from "./useUnauthorizedRedirect";

type HistoryTab = "charges" | "payments" | "reports";

function HistorySkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}

export function MemberHistoryPage() {
  const { data: summary, isPending, isError, error, refetch } = useMeSummary();
  const [tab, setTab] = useState<HistoryTab>("charges");
  useUnauthorizedRedirect(error);

  if (isPending) {
    return <HistorySkeleton />;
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
          title="Storico"
          description="Quote, pagamenti e segnalazioni del tuo account."
        />
        <ErrorBanner
          message={
            error instanceof ApiError
              ? error.message
              : "Non è stato possibile caricare lo storico. Riprova."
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
  const payments = [...summary.payments].sort(
    (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime(),
  );
  const reports = [...summary.reports].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const tabs: Array<{ id: HistoryTab; label: string; count: number }> = [
    { id: "charges", label: "Quote", count: charges.length },
    { id: "payments", label: "Pagamenti", count: payments.length },
    { id: "reports", label: "Segnalazioni", count: reports.length },
  ];

  const activeTab = tabs.find((item) => item.id === tab) ?? tabs[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Storico"
        description="Tutte le quote, i pagamenti registrati e le segnalazioni del tuo account."
        actions={
          <Link to="/me" className="btn btn-secondary">
            La mia situazione
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Totale addebitato"
          value={formatMoney(summary.totalChargedCents)}
          hint="Quote non azzerate"
          icon={ReceiptText}
        />
        <StatCard
          label="Totale pagato"
          value={formatMoney(summary.totalPaidCents)}
          hint="Pagamenti registrati"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Saldo"
          value={formatMoney(summary.balanceCents)}
          hint={summary.balanceCents > 0 ? "Da pagare" : "Sei in regola"}
          icon={Wallet}
          tone={
            summary.balanceCents > 0
              ? "danger"
              : summary.balanceCents < 0
                ? "info"
                : "success"
          }
        />
      </div>

      <Card>
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight">{activeTab.label}</h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
              {activeTab.count === 1
                ? "1 elemento"
                : `${activeTab.count} elementi`}
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1 rounded-xl p-1"
            role="tablist"
            aria-label="Sezioni dello storico"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            {tabs.map((item) => {
              const isActive = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
                    !isActive && "hover:bg-[var(--surface-3)]",
                  )}
                  style={
                    isActive
                      ? { background: "var(--brand)", color: "var(--brand-contrast)" }
                      : { color: "var(--muted)" }
                  }
                >
                  {item.label}
                  <span className="ml-1.5 text-xs opacity-70">{item.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {tab === "charges" ? (
          charges.length > 0 ? (
            <ChargesTable charges={charges} />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="Nessuna quota"
              description="Non ci sono ancora quote registrate sul tuo account."
            />
          )
        ) : null}

        {tab === "payments" ? (
          payments.length > 0 ? (
            <PaymentsTable payments={payments} />
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title="Nessun pagamento"
              description="I pagamenti registrati dall'amministratore compariranno qui."
            />
          )
        ) : null}

        {tab === "reports" ? (
          reports.length > 0 ? (
            <ReportsTable reports={reports} />
          ) : (
            <EmptyState
              icon={Inbox}
              title="Nessuna segnalazione"
              description="Le segnalazioni di pagamento inviate compariranno qui con il loro stato."
            />
          )
        ) : null}
      </Card>
    </div>
  );
}
