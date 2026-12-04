import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
} from "lucide-react";
import { useState } from "react";
import { apiGet, apiPatch, apiPost } from "../../api/client";
import {
  Button,
  Card,
  CardBody,
  ChargeBadge,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  PeriodBadge,
  Skeleton,
  useToast,
} from "../../components/ui";
import { formatDate, formatMoney, percent } from "../../lib/format";
import type { Charge, PeriodDetail } from "../../types";
import { usePeriods } from "./hooks";
import { errorMessage, MONTH_NAMES } from "./lib";
import {
  ConfirmDialog,
  MoneyCell,
  MonthYearPicker,
  PaymentFormModal,
} from "./components";

function ProgressBar({ value }: { value: number }) {
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full"
      style={{ background: "var(--surface-3)" }}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: "var(--brand)" }}
      />
    </div>
  );
}

export function PeriodsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const periodsQuery = usePeriods();

  const now = new Date();
  const [createOpen, setCreateOpen] = useState(false);
  const [createMonth, setCreateMonth] = useState(now.getMonth() + 1);
  const [createYear, setCreateYear] = useState(now.getFullYear());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [waiveTarget, setWaiveTarget] = useState<Charge | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{
    userId: string;
    amountCents: number;
  } | null>(null);

  const detailQuery = useQuery({
    queryKey: ["period", selectedId],
    queryFn: () => apiGet<{ period: PeriodDetail }>(`/periods/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const invalidateAll = () => {
    for (const key of [
      "periods",
      "period",
      "dashboard",
      "members",
      "payments",
      "charges",
    ]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const createMutation = useMutation({
    mutationFn: (payload: { year: number; month: number }) =>
      apiPost<{ period: PeriodDetail }>("/periods", payload),
    onSuccess: (result) => {
      toast.success(`Periodo ${result.period.label} creato.`);
      invalidateAll();
      setCreateOpen(false);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remindMutation = useMutation({
    mutationFn: (chargeId: string) => apiPost<{ sent: boolean }>(`/charges/${chargeId}/remind`),
    onSuccess: (result) => {
      if (result.sent) {
        toast.success("Sollecito inviato.");
      } else {
        toast.info("Sollecito non inviato: controlla il registro email.");
      }
      queryClient.invalidateQueries({ queryKey: ["mail-log"] });
      queryClient.invalidateQueries({ queryKey: ["charges"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const waiveMutation = useMutation({
    mutationFn: (payload: { chargeId: string; waived: boolean }) =>
      apiPatch<{ charge: Charge }>(`/charges/${payload.chargeId}`, { waived: payload.waived }),
    onSuccess: (_result, variables) => {
      toast.success(variables.waived ? "Quota azzerata." : "Quota ripristinata.");
      setWaiveTarget(null);
      invalidateAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const generateMutation = useMutation({
    mutationFn: (periodId: string) =>
      apiPost<{ period: PeriodDetail }>(`/periods/${periodId}/generate`),
    onSuccess: () => {
      toast.success("Quote rigenerate per il periodo.");
      invalidateAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const closeMutation = useMutation({
    mutationFn: (periodId: string) =>
      apiPost<{ period: PeriodDetail }>(`/periods/${periodId}/close`),
    onSuccess: () => {
      toast.success("Periodo chiuso.");
      setCloseConfirm(false);
      invalidateAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const periods = periodsQuery.data ?? [];
  const detail = detailQuery.data?.period;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Periodi</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            Quote mensili, scadenze e stato degli addebiti del piano Family.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Crea periodo
        </Button>
      </div>

      {periodsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-[210px]" />
          ))}
        </div>
      ) : periodsQuery.isError ? (
        <div className="space-y-3">
          <ErrorBanner message={errorMessage(periodsQuery.error)} />
          <Button variant="secondary" size="sm" onClick={() => periodsQuery.refetch()}>
            Riprova
          </Button>
        </div>
      ) : periods.length === 0 ? (
        <Card>
          <EmptyState
            icon={CalendarDays}
            title="Nessun periodo"
            description="Crea il periodo del mese corrente per generare le quote dei membri attivi."
            action={
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Crea periodo
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {periods.map((period) => {
            const progress = percent(period.collectedCents, period.expectedCents);
            return (
              <Card key={period.id}>
                <CardBody className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold">{period.label}</p>
                      <p className="mt-0.5 text-xs" style={{ color: "var(--muted)" }}>
                        Scadenza {formatDate(period.dueDate)}
                      </p>
                    </div>
                    <PeriodBadge status={period.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="panel p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                        Previsto
                      </p>
                      <p className="mt-0.5">
                        <MoneyCell cents={period.expectedCents} className="text-sm" />
                      </p>
                    </div>
                    <div className="panel p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                        Incassato
                      </p>
                      <p className="mt-0.5">
                        <MoneyCell cents={period.collectedCents} className="text-sm" />
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <ProgressBar value={progress} />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: "var(--muted)" }}>
                      <span>{progress}% incassato</span>
                      <span>
                        {period.paidCount}/{period.chargeCount} pagate · {period.pendingCount} in
                        attesa
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedId(period.id)}>
                      Dettagli
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Crea periodo"
        description="Le quote vengono divise in parti uguali tra i membri attivi."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
            >
              Annulla
            </Button>
            <Button
              onClick={() => createMutation.mutate({ year: createYear, month: createMonth })}
              loading={createMutation.isPending}
            >
              Crea periodo
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field
            label="Mese e anno"
            hint={`Verrà creato il periodo ${MONTH_NAMES[createMonth - 1]} ${createYear}.`}
          >
            <MonthYearPicker
              month={createMonth}
              year={createYear}
              onChange={({ month, year }) => {
                setCreateMonth(month);
                setCreateYear(year);
              }}
              disabled={createMutation.isPending}
            />
          </Field>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            La data di scadenza è impostata automaticamente dalle impostazioni. Le quote dei
            membri che si aggiungono dopo la creazione possono essere generate con “Rigenera
            quote”.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detail?.label ?? "Dettaglio periodo"}
        description={detail ? `Scadenza ${formatDate(detail.dueDate)}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelectedId(null)}>
              Chiudi
            </Button>
            {detail ? (
              <Button
                variant="secondary"
                onClick={() => generateMutation.mutate(detail.id)}
                loading={generateMutation.isPending}
              >
                <RefreshCw className="h-4 w-4" />
                Rigenera quote
              </Button>
            ) : null}
            {detail && detail.status === "OPEN" ? (
              <Button variant="secondary" onClick={() => setCloseConfirm(true)}>
                <CheckCircle2 className="h-4 w-4" />
                Chiudi periodo
              </Button>
            ) : null}
          </>
        }
      >
        {detailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-52" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorBanner message={errorMessage(detailQuery.error)} />
        ) : detail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <PeriodBadge status={detail.status} />
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {detail.chargeCount} quote · {detail.paidCount} pagate · {detail.pendingCount} in
                attesa
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Previsto
                </p>
                <p className="mt-1">
                  <MoneyCell cents={detail.expectedCents} className="text-lg" />
                </p>
              </div>
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Incassato
                </p>
                <p className="mt-1">
                  <MoneyCell cents={detail.collectedCents} className="text-lg" />
                </p>
              </div>
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Da incassare
                </p>
                <p className="mt-1">
                  <MoneyCell
                    cents={Math.max(detail.expectedCents - detail.collectedCents, 0)}
                    highlightDebt
                    className="text-lg"
                  />
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <ProgressBar value={percent(detail.collectedCents, detail.expectedCents)} />
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                {percent(detail.collectedCents, detail.expectedCents)}% incassato ·{" "}
                {periodRemaining(detail)}
              </p>
            </div>

            <section>
              {detail.charges.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Nessuna quota"
                  description="Usa “Rigenera quote” per creare gli addebiti del periodo."
                />
              ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Membro</th>
                      <th className="text-right">Importo</th>
                      <th className="text-right">Pagato</th>
                      <th>Stato</th>
                      <th className="text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.charges.map((charge) => {
                      const remaining = Math.max(charge.amountCents - charge.paidCents, 0);
                      return (
                        <tr key={charge.id}>
                          <td>
                            <p className="text-sm font-semibold">
                              {charge.user?.name ?? "Membro"}
                            </p>
                            <p className="text-xs" style={{ color: "var(--muted)" }}>
                              {charge.user?.email ?? "—"}
                            </p>
                          </td>
                          <td className="text-right">
                            <MoneyCell cents={charge.amountCents} />
                          </td>
                          <td className="text-right">
                            <MoneyCell cents={charge.paidCents} muted />
                          </td>
                          <td>
                            <ChargeBadge status={charge.status} />
                          </td>
                          <td>
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Registra pagamento"
                                aria-label={`Registra pagamento per ${charge.user?.name ?? "membro"}`}
                                disabled={remaining <= 0}
                                onClick={() => {
                                  setPaymentTarget({
                                    userId: charge.userId,
                                    amountCents: remaining,
                                  });
                                }}
                              >
                                <CreditCard className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Invia sollecito"
                                aria-label={`Invia sollecito per ${charge.user?.name ?? "membro"}`}
                                disabled={
                                  remindMutation.isPending ||
                                  charge.status === "PAID" ||
                                  charge.status === "WAIVED"
                                }
                                onClick={() => remindMutation.mutate(charge.id)}
                              >
                                <Send className="h-4 w-4" />
                              </Button>
                              {charge.waived ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Ripristina quota"
                                  aria-label="Ripristina quota"
                                  onClick={() =>
                                    waiveMutation.mutate({ chargeId: charge.id, waived: false })
                                  }
                                >
                                  <RotateCcw className="h-4 w-4" />
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Azzera quota"
                                  aria-label="Azzera quota"
                                  disabled={charge.paidCents > 0}
                                  onClick={() => setWaiveTarget(charge)}
                                >
                                  <Ban className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}
            </section>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(waiveTarget)}
        onClose={() => setWaiveTarget(null)}
        onConfirm={() => {
          if (waiveTarget) {
            waiveMutation.mutate({ chargeId: waiveTarget.id, waived: true });
          }
        }}
        loading={waiveMutation.isPending}
        title="Azzerare la quota?"
        description={
          waiveTarget
            ? `La quota da ${formatMoney(waiveTarget.amountCents)} di ${
                waiveTarget.user?.name ?? "questo membro"
              } verrà esclusa dal totale da incassare.`
            : undefined
        }
        confirmLabel="Azzera quota"
      />

      <ConfirmDialog
        open={closeConfirm}
        onClose={() => setCloseConfirm(false)}
        onConfirm={() => {
          if (selectedId) {
            closeMutation.mutate(selectedId);
          }
        }}
        loading={closeMutation.isPending}
        title="Chiudere il periodo?"
        description="Il periodo verrà segnato come chiuso. Le quote e i pagamenti restano comunque consultabili."
        confirmLabel="Chiudi periodo"
        variant="primary"
      />

      <PaymentFormModal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        initialUserId={paymentTarget?.userId}
        initialAmountCents={paymentTarget?.amountCents}
        initialPeriodId={selectedId ?? undefined}
      />
    </div>
  );
}

function periodRemaining(detail: PeriodDetail): string {
  const remaining = Math.max(detail.expectedCents - detail.collectedCents, 0);
  return `${formatMoney(remaining)} ancora da incassare`;
}
