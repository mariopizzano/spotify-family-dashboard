import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  Eye,
  KeyRound,
  Pencil,
  Search,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../api/client";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ChargeBadge,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  ReportBadge,
  Select,
  Skeleton,
  UserStatusBadge,
  useToast,
} from "../../components/ui";
import { formatDate, formatDateTime } from "../../lib/format";
import type { Charge, Member, Payment, PaymentReport } from "../../types";
import { useMembers } from "./hooks";
import { errorMessage, PAYMENT_METHOD_LABELS } from "./lib";
import {
  ConfirmDialog,
  MemberFormModal,
  MoneyCell,
  PaymentFormModal,
} from "./components";

interface MemberDetailResponse {
  member: Member;
  charges: Charge[];
  payments: Payment[];
  reports: PaymentReport[];
}

export function MembersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<Member | null>(null);
  const [paymentFor, setPaymentFor] = useState<Member | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const membersQuery = useMembers({
    q: debouncedSearch || undefined,
    status: status || undefined,
  });

  const detailQuery = useQuery({
    queryKey: ["member", detailId],
    queryFn: () => apiGet<MemberDetailResponse>(`/members/${detailId}`),
    enabled: Boolean(detailId),
  });

  const invalidateMembers = () => {
    queryClient.invalidateQueries({ queryKey: ["members"] });
    queryClient.invalidateQueries({ queryKey: ["member"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const inviteMutation = useMutation({
    mutationFn: (id: string) => apiPost<{ sent: boolean }>(`/members/${id}/invite`),
    onSuccess: (result) => {
      if (result.sent) {
        toast.success("Invito inviato.");
      } else {
        toast.info("Invito non inviato: controlla il registro email.");
      }
      queryClient.invalidateQueries({ queryKey: ["mail-log"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => apiPost<{ sent: boolean }>(`/members/${id}/reset-password`),
    onSuccess: (result) => {
      if (result.sent) {
        toast.success("Email di reset password inviata.");
      } else {
        toast.info("Reset password non inviato: controlla il registro email.");
      }
      queryClient.invalidateQueries({ queryKey: ["mail-log"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const suspendMutation = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/members/${id}`),
    onSuccess: () => {
      toast.success("Membro sospeso.");
      setSuspendTarget(null);
      invalidateMembers();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) =>
      apiPatch<{ member: Member }>(`/members/${id}`, { status: "ACTIVE" }),
    onSuccess: () => {
      toast.success("Membro riattivato.");
      invalidateMembers();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const members = membersQuery.data ?? [];
  const detail = detailQuery.data;
  const hasFilters = Boolean(debouncedSearch || status);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (member: Member) => {
    setEditing(member);
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Membri</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            Gestisci le persone del piano Family, i loro saldi e gli accessi.
          </p>
        </div>
        <Button onClick={openCreate}>
          <UserPlus className="h-4 w-4" />
          Nuovo membro
        </Button>
      </div>

      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="label" htmlFor="member-search">
              Cerca
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--muted)" }}
              />
              <Input
                id="member-search"
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nome, email o nome Spotify…"
              />
            </div>
          </div>
          <Field label="Stato" htmlFor="member-status" className="sm:w-48">
            <Select
              id="member-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Tutti</option>
              <option value="ACTIVE">Attivi</option>
              <option value="INVITED">Invitati</option>
              <option value="SUSPENDED">Sospesi</option>
            </Select>
          </Field>
          {hasFilters ? (
            <Button
              variant="ghost"
              onClick={() => {
                setSearch("");
                setStatus("");
              }}
            >
              Azzera filtri
            </Button>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Elenco membri"
          description={
            membersQuery.isSuccess
              ? `${members.length} ${members.length === 1 ? "membro" : "membri"}`
              : undefined
          }
        />
        {membersQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-14" />
            ))}
          </CardBody>
        ) : membersQuery.isError ? (
          <CardBody className="space-y-3">
            <ErrorBanner message={errorMessage(membersQuery.error)} />
            <Button variant="secondary" size="sm" onClick={() => membersQuery.refetch()}>
              Riprova
            </Button>
          </CardBody>
        ) : members.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? "Nessun membro trovato" : "Nessun membro"}
            description={
              hasFilters
                ? "Prova a cambiare i filtri o la ricerca."
                : "Aggiungi la prima persona al piano Family."
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setStatus("");
                  }}
                >
                  Azzera filtri
                </Button>
              ) : (
                <Button onClick={openCreate}>
                  <UserPlus className="h-4 w-4" />
                  Nuovo membro
                </Button>
              )
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Membro</th>
                  <th>Stato</th>
                  <th className="text-right">Saldo</th>
                  <th>Ultimo pagamento</th>
                  <th className="text-right">Azioni</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <button
                        type="button"
                        className="flex items-center gap-3 text-left"
                        onClick={() => setDetailId(member.id)}
                      >
                        <Avatar name={member.name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">
                            {member.name}
                            {member.role === "ADMIN" ? (
                              <Badge tone="brand" className="ml-2 align-middle">
                                Admin
                              </Badge>
                            ) : null}
                          </span>
                          <span
                            className="block truncate text-xs"
                            style={{ color: "var(--muted)" }}
                          >
                            {member.email}
                            {member.spotifyName ? ` · ${member.spotifyName}` : ""}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td>
                      <UserStatusBadge status={member.status} />
                    </td>
                    <td className="text-right">
                      <MoneyCell cents={member.balanceCents} highlightDebt />
                    </td>
                    <td className="whitespace-nowrap text-xs" style={{ color: "var(--muted)" }}>
                      {formatDate(member.lastPaymentAt)}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDetailId(member.id)}
                          title="Dettagli"
                          aria-label={`Dettagli di ${member.name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(member)}
                          title="Modifica"
                          aria-label={`Modifica ${member.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {member.role !== "ADMIN" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => inviteMutation.mutate(member.id)}
                            disabled={inviteMutation.isPending}
                            title="Reinvia invito"
                            aria-label={`Reinvia invito a ${member.name}`}
                          >
                            <Send className="h-4 w-4" />
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => resetMutation.mutate(member.id)}
                          disabled={resetMutation.isPending}
                          title="Invia reset password"
                          aria-label={`Reset password per ${member.name}`}
                        >
                          <KeyRound className="h-4 w-4" />
                        </Button>
                        {member.role !== "ADMIN" ? (
                          member.status === "SUSPENDED" ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => reactivateMutation.mutate(member.id)}
                              disabled={reactivateMutation.isPending}
                              title="Riattiva membro"
                              aria-label={`Riattiva ${member.name}`}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSuspendTarget(member)}
                              title="Sospendi membro"
                              aria-label={`Sospendi ${member.name}`}
                            >
                              <Ban className="h-4 w-4" />
                            </Button>
                          )
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <MemberFormModal open={formOpen} onClose={() => setFormOpen(false)} member={editing} />

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        onConfirm={() => {
          if (suspendTarget) {
            suspendMutation.mutate(suspendTarget.id);
          }
        }}
        loading={suspendMutation.isPending}
        title="Sospendere il membro?"
        description={
          suspendTarget
            ? `${suspendTarget.name} non potrà più accedere. Lo storico di pagamenti e quote resta invariato e potrai riattivarlo in seguito.`
            : undefined
        }
        confirmLabel="Sospendi"
      />

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={detail?.member.name ?? "Dettaglio membro"}
        description={detail?.member.email}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetailId(null)}>
              Chiudi
            </Button>
            {detail ? (
              <Button
                variant="secondary"
                onClick={() => {
                  openEdit(detail.member);
                  setDetailId(null);
                }}
              >
                <Pencil className="h-4 w-4" />
                Modifica
              </Button>
            ) : null}
            {detail ? (
              <Button
                onClick={() => {
                  setPaymentFor(detail.member);
                  setDetailId(null);
                }}
              >
                Registra pagamento
              </Button>
            ) : null}
          </>
        }
      >
        {detailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-40" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorBanner message={errorMessage(detailQuery.error)} />
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Saldo
                </p>
                <p className="mt-1">
                  <MoneyCell cents={detail.member.balanceCents} highlightDebt className="text-lg" />
                </p>
              </div>
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Addebitato
                </p>
                <p className="mt-1">
                  <MoneyCell cents={detail.member.chargedCents} className="text-lg" />
                </p>
              </div>
              <div className="panel p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Pagato
                </p>
                <p className="mt-1">
                  <MoneyCell cents={detail.member.paidCents} className="text-lg" />
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs" style={{ color: "var(--muted)" }}>
              <span className="inline-flex items-center gap-2">
                <UserStatusBadge status={detail.member.status} />
              </span>
              <span>Iscritto il {formatDate(detail.member.joinedAt)}</span>
              <span>Quote aperte: {detail.member.openCharges}</span>
              {detail.member.spotifyName ? <span>Spotify: {detail.member.spotifyName}</span> : null}
            </div>

            <section>
              <h3 className="mb-2 text-sm font-bold">Ultime quote</h3>
              {detail.charges.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Nessuna quota registrata.
                </p>
              ) : (
                <ul className="space-y-2">
                  {detail.charges.slice(0, 5).map((charge) => (
                    <li
                      key={charge.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
                      style={{ background: "var(--surface-2)" }}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {charge.period?.label ?? "Quota"}
                        </p>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          Scade il {formatDate(charge.dueDate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <MoneyCell cents={charge.amountCents} />
                        <ChargeBadge status={charge.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-bold">Ultimi pagamenti</h3>
              {detail.payments.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Nessun pagamento registrato.
                </p>
              ) : (
                <ul className="space-y-2">
                  {detail.payments.slice(0, 5).map((payment) => (
                    <li
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
                      style={{ background: "var(--surface-2)" }}
                    >
                      <div>
                        <p className="text-sm font-semibold">
                          {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                        </p>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          {formatDateTime(payment.paidAt)}
                          {payment.reference ? ` · ${payment.reference}` : ""}
                        </p>
                      </div>
                      <MoneyCell cents={payment.amountCents} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-bold">Segnalazioni</h3>
              {detail.reports.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  Nessuna segnalazione.
                </p>
              ) : (
                <ul className="space-y-2">
                  {detail.reports.slice(0, 5).map((report) => (
                    <li
                      key={report.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
                      style={{ background: "var(--surface-2)" }}
                    >
                      <div>
                        <p className="text-sm font-semibold">
                          {formatDate(report.paidAt)}
                          {report.charge?.period?.label
                            ? ` · ${report.charge.period.label}`
                            : ""}
                        </p>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          {report.note || "Nessuna nota"}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <MoneyCell cents={report.amountCents} />
                        <ReportBadge status={report.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : null}
      </Modal>

      <PaymentFormModal
        open={Boolean(paymentFor)}
        onClose={() => setPaymentFor(null)}
        initialUserId={paymentFor?.id}
        initialAmountCents={paymentFor ? Math.max(paymentFor.balanceCents, 0) : undefined}
      />
    </div>
  );
}
