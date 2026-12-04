import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarPlus,
  CreditCard,
  Inbox,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link } from "react-router-dom";
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Skeleton,
  StatCard,
  buttonClass,
} from "../../components/ui";
import { formatDate, formatMoney } from "../../lib/format";
import { useDashboard } from "./hooks";
import { MONTH_NAMES, PAYMENT_METHOD_LABELS } from "./lib";
import { MoneyCell } from "./components";

function shortMonthLabel(month: number, year: number, fallback: string): string {
  const name = MONTH_NAMES[month - 1];
  if (!name) {
    return fallback;
  }
  return `${name.slice(0, 3)} ${String(year).slice(-2)}`;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-[116px]" />
        ))}
      </div>
      <Skeleton className="h-[320px]" />
      <div className="grid gap-4 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[260px]" />
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { data, isLoading, isError, error, refetch } = useDashboard();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Amministrazione"
        title="Panoramica"
        description="Incassi, insoluti e andamento dell'abbonamento Family."
        actions={
          <>
            <Link to="/members" className={buttonClass("secondary", "sm")}>
              <UserPlus className="h-4 w-4" />
              Nuovo membro
            </Link>
            <Link to="/periods" className={buttonClass("secondary", "sm")}>
              <CalendarPlus className="h-4 w-4" />
              Nuovo periodo
            </Link>
            <Link to="/payments" className={buttonClass("primary", "sm")}>
              <CreditCard className="h-4 w-4" />
              Registra pagamento
            </Link>
          </>
        }
      />

      {isLoading ? <DashboardSkeleton /> : null}

      {isError ? (
        <div className="space-y-3">
          <ErrorBanner
            message={
              error instanceof Error
                ? error.message
                : "Impossibile caricare la panoramica."
            }
          />
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => refetch()}>
            Riprova
          </button>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Incassato questo mese"
              value={formatMoney(data.totals.collectedThisMonthCents)}
              hint={`Su ${formatMoney(data.totals.expectedThisMonthCents)} previsti`}
              icon={Wallet}
              tone="success"
            />
            <StatCard
              label="Da incassare"
              value={formatMoney(data.totals.outstandingCents)}
              hint={
                data.totals.overdueMembers > 0
                  ? `${data.totals.overdueMembers} membri in ritardo`
                  : "Nessun membro in ritardo"
              }
              icon={CreditCard}
              tone={data.totals.outstandingCents > 0 ? "warning" : "neutral"}
            />
            <StatCard
              label="Membri attivi"
              value={data.totals.activeMembers}
              hint={
                data.currentPeriod
                  ? `Periodo corrente: ${data.currentPeriod.label}`
                  : "Nessun periodo aperto"
              }
              icon={Users}
              tone="brand"
            />
            <StatCard
              label="Segnalazioni da verificare"
              value={data.totals.pendingReports}
              hint={
                data.totals.pendingReports > 0
                  ? "Richiedono la tua attenzione"
                  : "Nessuna segnalazione in attesa"
              }
              icon={Inbox}
              tone={data.totals.pendingReports > 0 ? "warning" : "neutral"}
            />
          </div>

          <Card>
            <CardHeader
              title="Ultimi 12 mesi"
              description="Quote previste e incassate mese per mese."
              action={
                data.currentPeriod ? (
                  <span className="badge badge-brand">{data.currentPeriod.label}</span>
                ) : null
              }
            />
            <CardBody>
              {data.monthly.length === 0 ? (
                <EmptyState
                  icon={BellRing}
                  title="Nessun dato disponibile"
                  description="Crea un periodo per iniziare a registrare quote e incassi."
                  action={
                    <Link to="/periods" className={buttonClass("primary", "sm")}>
                      Vai ai periodi
                    </Link>
                  }
                />
              ) : (
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.monthly.map((entry) => ({
                        ...entry,
                        short: shortMonthLabel(entry.month, entry.year, entry.label),
                      }))}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                      barGap={4}
                    >
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="short"
                        tickLine={false}
                        axisLine={{ stroke: "var(--border)" }}
                        tick={{ fill: "var(--muted)", fontSize: 11 }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        width={64}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "var(--muted)", fontSize: 11 }}
                        tickFormatter={(value) => `€${Math.round(Number(value) / 100)}`}
                      />
                      <Tooltip
                        cursor={{ fill: "color-mix(in srgb, var(--brand) 8%, transparent)" }}
                        formatter={(value) => formatMoney(Number(value))}
                        contentStyle={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: 12,
                          color: "var(--text)",
                          fontSize: 12,
                        }}
                        labelStyle={{ color: "var(--muted)" }}
                        itemStyle={{ color: "var(--text)" }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: 12, color: "var(--muted)" }}
                        iconType="circle"
                      />
                      <Bar
                        dataKey="expectedCents"
                        name="Previsto"
                        fill="color-mix(in srgb, var(--brand) 30%, transparent)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        dataKey="collectedCents"
                        name="Incassato"
                        fill="var(--brand)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardBody>
          </Card>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card>
              <CardHeader
                title="Scadenze vicine"
                description="Prossime quote da incassare."
                action={
                  <Link
                    to="/periods"
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--brand-strong)" }}
                  >
                    Periodi <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <CardBody className="p-0">
                {data.upcoming.length === 0 ? (
                  <EmptyState
                    icon={BellRing}
                    title="Nessuna scadenza"
                    description="Tutte le quote risultano saldate."
                  />
                ) : (
                  <ul>
                    {data.upcoming.slice(0, 5).map((charge) => (
                      <li
                        key={charge.id}
                        className="border-b last:border-0"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <Link
                          to="/periods"
                          className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5"
                        >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {charge.user?.name ?? "Membro"}
                          </p>
                          <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                            {charge.period?.label ?? "Quota"} · scade il{" "}
                            {formatDate(charge.dueDate)}
                          </p>
                        </div>
                        <MoneyCell cents={charge.amountCents - charge.paidCents} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Ultimi pagamenti"
                description="Incassi registrati di recente."
                action={
                  <Link
                    to="/payments"
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--brand-strong)" }}
                  >
                    Tutti <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <CardBody className="p-0">
                {data.recentPayments.length === 0 ? (
                  <EmptyState
                    icon={CreditCard}
                    title="Nessun pagamento"
                    description="Gli incassi registrati appariranno qui."
                  />
                ) : (
                  <ul>
                    {data.recentPayments.slice(0, 5).map((payment) => (
                      <li
                        key={payment.id}
                        className="border-b last:border-0"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <Link
                          to="/payments"
                          className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5"
                        >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {payment.user?.name ?? "Membro"}
                          </p>
                          <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                            {formatDate(payment.paidAt)} ·{" "}
                            {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                          </p>
                        </div>
                        <MoneyCell cents={payment.amountCents} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Chi deve pagare"
                description="Saldi aperti più alti."
                action={
                  <Link
                    to="/members"
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: "var(--brand-strong)" }}
                  >
                    Membri <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <CardBody className="p-0">
                {data.topDebtors.length === 0 ? (
                  <EmptyState
                    icon={Wallet}
                    title="Nessun debito"
                    description="Tutti i membri sono in regola."
                  />
                ) : (
                  <ul>
                    {data.topDebtors.slice(0, 5).map((debtor) => (
                      <li
                        key={debtor.id}
                        className="border-b last:border-0"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <Link
                          to="/members"
                          className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                        >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{debtor.name}</p>
                          <p className="mt-0.5 truncate text-xs" style={{ color: "var(--muted)" }}>
                            {debtor.email}
                          </p>
                        </div>
                        <MoneyCell cents={debtor.balanceCents} highlightDebt />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>

          {data.totals.pendingReports > 0 ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
              style={{
                background: "var(--warning-bg)",
                border: "1px solid var(--warning-border)",
              }}
            >
              <div className="flex items-center gap-2.5 text-sm" style={{ color: "var(--warning)" }}>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {data.totals.pendingReports} segnalazioni di pagamento attendono una verifica.
                </span>
              </div>
              <Link to="/reports" className={buttonClass("secondary", "sm")}>
                Verifica ora
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}

          {data.currentPeriod ? (
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Periodo corrente {data.currentPeriod.label} ·{" "}
              {formatMoney(data.currentPeriod.collectedCents)} incassati su{" "}
              {formatMoney(data.currentPeriod.expectedCents)}.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
