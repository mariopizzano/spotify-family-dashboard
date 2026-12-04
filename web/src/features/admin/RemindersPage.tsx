import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Send,
  Users,
  AlertTriangle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { apiGet, apiPost, buildQuery } from "../../api/client";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ChargeBadge,
  EmptyState,
  ErrorBanner,
  Skeleton,
  useToast,
} from "../../components/ui";
import { formatDate, formatMoney } from "../../lib/format";
import type { Charge } from "../../types";
import { useMembers, useSettings } from "./hooks";
import { errorMessage, formatDaysList } from "./lib";
import { ConfirmDialog, MoneyCell, StatusDot } from "./components";

interface DebtorGroup {
  userId: string;
  name: string;
  email: string;
  totalDueCents: number;
  earliestDueDate: string;
  charges: Charge[];
}

function isOverdue(dueDate: string): boolean {
  return new Date(dueDate).getTime() < Date.now();
}

export function RemindersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);

  const chargesQuery = useQuery({
    queryKey: ["charges", "reminders"],
    queryFn: async () => {
      const [pending, partial] = await Promise.all([
        apiGet<{ charges: Charge[] }>(`/charges${buildQuery({ status: "PENDING" })}`),
        apiGet<{ charges: Charge[] }>(`/charges${buildQuery({ status: "PARTIAL" })}`),
      ]);
      return [...pending.charges, ...partial.charges].filter(
        (charge) => !charge.waived && charge.amountCents - charge.paidCents > 0,
      );
    },
  });

  const membersQuery = useMembers();
  const settingsQuery = useSettings();

  const memberMap = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    for (const member of membersQuery.data ?? []) {
      map.set(member.id, { name: member.name, email: member.email });
    }
    return map;
  }, [membersQuery.data]);

  const groups = useMemo<DebtorGroup[]>(() => {
    const map = new Map<string, DebtorGroup>();
    for (const charge of chargesQuery.data ?? []) {
      const existing = map.get(charge.userId);
      const member = memberMap.get(charge.userId);
      const name = member?.name ?? charge.user?.name ?? "Membro";
      const email = member?.email ?? charge.user?.email ?? "";
      if (existing) {
        existing.charges.push(charge);
        existing.totalDueCents += charge.amountCents - charge.paidCents;
        if (new Date(charge.dueDate) < new Date(existing.earliestDueDate)) {
          existing.earliestDueDate = charge.dueDate;
        }
      } else {
        map.set(charge.userId, {
          userId: charge.userId,
          name,
          email,
          totalDueCents: charge.amountCents - charge.paidCents,
          earliestDueDate: charge.dueDate,
          charges: [charge],
        });
      }
    }
    const result = [...map.values()];
    for (const group of result) {
      group.charges.sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      );
    }
    return result.sort(
      (a, b) =>
        new Date(a.earliestDueDate).getTime() - new Date(b.earliestDueDate).getTime(),
    );
  }, [chargesQuery.data, memberMap]);

  const allChargeIds = useMemo(
    () => groups.flatMap((group) => group.charges.map((charge) => charge.id)),
    [groups],
  );

  const sendMutation = useMutation({
    mutationFn: async (chargeIds: string[]) => {
      let sent = 0;
      let failed = 0;
      for (const id of chargeIds) {
        try {
          const result = await apiPost<{ sent: boolean }>(`/charges/${id}/remind`);
          if (result.sent) {
            sent += 1;
          } else {
            failed += 1;
          }
        } catch {
          failed += 1;
        }
      }
      return { sent, failed };
    },
    onSuccess: (result) => {
      setConfirmAll(false);
      setSelected(new Set());
      if (result.sent > 0) {
        toast.success(
          `${result.sent} ${result.sent === 1 ? "sollecito inviato" : "solleciti inviati"}.`,
        );
      }
      if (result.failed > 0) {
        toast.error(
          `${result.failed} ${result.failed === 1 ? "sollecito non inviato" : "solleciti non inviati"}. Controlla il registro email.`,
        );
      }
      if (result.sent === 0 && result.failed === 0) {
        toast.info("Nessun sollecito da inviare.");
      }
      queryClient.invalidateQueries({ queryKey: ["charges"] });
      queryClient.invalidateQueries({ queryKey: ["mail-log"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const toggle = (chargeId: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(chargeId)) {
        next.delete(chargeId);
      } else {
        next.add(chargeId);
      }
      return next;
    });
  };

  const allSelected = allChargeIds.length > 0 && allChargeIds.every((id) => selected.has(id));
  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(allChargeIds));
  };

  const settings = settingsQuery.data;
  const now = new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Solleciti</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            Anteprima dei promemoria di pagamento e invio manuale ai membri morosi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => setConfirmAll(true)}
            disabled={allChargeIds.length === 0 || sendMutation.isPending}
          >
            <Send className="h-4 w-4" />
            Invia a tutti i membri
          </Button>
          <Button
            onClick={() => sendMutation.mutate([...selected])}
            disabled={selected.size === 0 || sendMutation.isPending}
            loading={sendMutation.isPending && selected.size > 0}
          >
            <BellRing className="h-4 w-4" />
            Invia ai selezionati ({selected.size})
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Programmazione automatica"
          description="I solleciti automatici partono ogni giorno alle 08:00 (Europe/Rome)."
          action={
            settings ? (
              <span className="badge badge-neutral">{settings.timezone}</span>
            ) : null
          }
        />
        <CardBody>
          {settingsQuery.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-20" />
              ))}
            </div>
          ) : settingsQuery.isError ? (
            <ErrorBanner message="Impossibile caricare le impostazioni dei solleciti." />
          ) : settings ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="panel p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    Prima della scadenza
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {settings.reminderBeforeDays.length > 0
                      ? `${formatDaysList(settings.reminderBeforeDays)} giorni prima`
                      : "Disattivato"}
                  </p>
                </div>
                <div className="panel p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    Il giorno della scadenza
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    Giorno {settings.dueDay} del mese
                  </p>
                </div>
                <div className="panel p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    Dopo la scadenza
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {settings.reminderAfterDays.length > 0
                      ? `${formatDaysList(settings.reminderAfterDays)} giorni dopo`
                      : "Disattivato"}
                  </p>
                </div>
              </div>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                I testi delle email sono fissati nel backend. Da questa pagina puoi verificare
                destinatario, importo e periodo prima dell'invio manuale. La generazione del
                periodo avviene dal giorno {settings.billingDay} di ogni mese.
              </p>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Membri da sollecitare"
          description={
            chargesQuery.isSuccess
              ? `${groups.length} ${groups.length === 1 ? "membro" : "membri"} · ${allChargeIds.length} quote aperte`
              : undefined
          }
          action={
            allChargeIds.length > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  style={{ accentColor: "var(--brand)" }}
                  checked={allSelected}
                  onChange={toggleAll}
                />
                Seleziona tutti
              </label>
            ) : null
          }
        />
        {chargesQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-32" />
            ))}
          </CardBody>
        ) : chargesQuery.isError ? (
          <CardBody className="space-y-3">
            <ErrorBanner message={errorMessage(chargesQuery.error)} />
            <Button variant="secondary" size="sm" onClick={() => chargesQuery.refetch()}>
              Riprova
            </Button>
          </CardBody>
        ) : groups.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Nessun moroso"
            description="Tutte le quote risultano saldate o azzerate."
            action={
              <span className="badge badge-success">
                <CheckCircle2 className="h-3.5 w-3.5" /> Tutto in regola
              </span>
            }
          />
        ) : (
          <CardBody className="space-y-3">
            {groups.map((group) => {
              const overdue = isOverdue(group.earliestDueDate);
              const groupSelected = group.charges.every((charge) => selected.has(charge.id));
              return (
                <div
                  key={group.userId}
                  className="rounded-xl border"
                  style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                    <label className="flex min-w-0 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        style={{ accentColor: "var(--brand)" }}
                        checked={groupSelected}
                        onChange={() => {
                          setSelected((previous) => {
                            const next = new Set(previous);
                            for (const charge of group.charges) {
                              if (groupSelected) {
                                next.delete(charge.id);
                              } else {
                                next.add(charge.id);
                              }
                            }
                            return next;
                          });
                        }}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{group.name}</span>
                        <span className="block truncate text-xs" style={{ color: "var(--muted)" }}>
                          {group.email || "Email non disponibile"} ·{" "}
                          {group.charges.length}{" "}
                          {group.charges.length === 1 ? "quota" : "quote"}
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-3">
                      <StatusDot
                        tone={overdue ? "danger" : "warning"}
                        label={overdue ? "Scaduto" : "Da pagare"}
                      />
                      <MoneyCell cents={group.totalDueCents} highlightDebt className="text-sm" />
                    </div>
                  </div>
                  <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
                    {group.charges.map((charge) => {
                      const remaining = charge.amountCents - charge.paidCents;
                      const chargeOverdue = isOverdue(charge.dueDate);
                      return (
                        <li
                          key={charge.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <label className="flex min-w-0 cursor-pointer items-center gap-3">
                            <input
                              type="checkbox"
                              className="h-4 w-4"
                              style={{ accentColor: "var(--brand)" }}
                              checked={selected.has(charge.id)}
                              onChange={() => toggle(charge.id)}
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold">
                                {charge.period?.label ?? "Quota"}
                              </span>
                              <span
                                className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                style={{ color: "var(--muted)" }}
                              >
                                <CalendarClock className="h-3 w-3" />
                                Scade il {formatDate(charge.dueDate)}
                                {chargeOverdue ? (
                                  <span
                                    className="inline-flex items-center gap-1 font-semibold"
                                    style={{ color: "var(--danger)" }}
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    in ritardo
                                  </span>
                                ) : null}
                                <ChargeBadge status={charge.status} />
                              </span>
                            </span>
                          </label>
                          <div className="flex items-center gap-3">
                            <MoneyCell cents={remaining} />
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Invia sollecito"
                              aria-label={`Invia sollecito a ${group.name} per ${charge.period?.label ?? "la quota"}`}
                              onClick={() => sendMutation.mutate([charge.id])}
                              loading={sendMutation.isPending}
                            >
                              <Send className="h-4 w-4" />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </CardBody>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--muted)" }}>
        <Users className="h-3.5 w-3.5" />
        Totale da incassare:{" "}
        <span className="money font-semibold" style={{ color: "var(--text)" }}>
          {formatMoney(groups.reduce((sum, group) => sum + group.totalDueCents, 0))}
        </span>
        <span>· Aggiornato {formatDate(now)}</span>
      </div>

      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        onConfirm={() => sendMutation.mutate(allChargeIds)}
        loading={sendMutation.isPending}
        title="Inviare a tutti i morosi?"
        description={
          <>
            Verranno inviati {allChargeIds.length} solleciti a {groups.length} membri. I testi
            delle email sono predefiniti dal backend.
          </>
        }
        confirmLabel="Invia a tutti"
        variant="primary"
      />

      <p className="text-xs" style={{ color: "var(--muted)" }}>
        {allChargeIds.length > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <Send className="h-3 w-3" />
            Puoi inviare un singolo sollecito dal pulsante accanto a ogni quota.
          </span>
        ) : null}
      </p>
    </div>
  );
}
