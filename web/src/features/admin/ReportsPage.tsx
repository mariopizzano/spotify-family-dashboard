import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Inbox, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { apiGet, apiPost } from "../../api/client";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  buttonClass,
  useToast,
} from "../../components/ui";
import { formatDate, formatMoney } from "../../lib/format";
import type { PaymentMethod, PaymentReport } from "../../types";
import {
  PAYMENT_METHOD_LABELS,
  centsToEuroInput,
  errorMessage,
  parseEuroToCents,
} from "./lib";
import { MoneyCell } from "./components";

const METHODS: PaymentMethod[] = ["BANK", "CASH", "OTHER"];
type HistoryTab = "APPROVED" | "REJECTED";

interface ApproveForm {
  amount: string;
  paidAt: string;
  method: PaymentMethod;
  notes: string;
}

export function ReportsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<HistoryTab>("APPROVED");
  const [approveTarget, setApproveTarget] = useState<PaymentReport | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentReport | null>(null);
  const [approveForm, setApproveForm] = useState<ApproveForm>({
    amount: "",
    paidAt: "",
    method: "BANK",
    notes: "",
  });
  const [amountError, setAmountError] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState("");

  const reportsQuery = useQuery({
    queryKey: ["reports"],
    queryFn: () => apiGet<{ reports: PaymentReport[] }>("/reports"),
    select: (data) => data.reports,
  });

  useEffect(() => {
    if (!approveTarget) {
      return;
    }
    setApproveForm({
      amount: centsToEuroInput(approveTarget.amountCents),
      paidAt: approveTarget.paidAt.slice(0, 10),
      method: approveTarget.method,
      notes: approveTarget.note ?? "",
    });
    setAmountError(null);
  }, [approveTarget]);

  useEffect(() => {
    if (rejectTarget) {
      setAdminNote("");
    }
  }, [rejectTarget]);

  const invalidateAll = () => {
    for (const key of [
      "reports",
      "payments",
      "members",
      "periods",
      "period",
      "charges",
      "dashboard",
    ]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const approveMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      amountCents: number;
      paidAt: string;
      method: PaymentMethod;
      notes?: string;
    }) =>
      apiPost<{ payment: unknown }>(`/reports/${payload.id}/approve`, {
        amountCents: payload.amountCents,
        paidAt: payload.paidAt,
        method: payload.method,
        notes: payload.notes,
      }),
    onSuccess: () => {
      toast.success("Segnalazione approvata e pagamento registrato.");
      setApproveTarget(null);
      invalidateAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; adminNote?: string }) =>
      apiPost<{ report: PaymentReport }>(`/reports/${payload.id}/reject`, {
        adminNote: payload.adminNote,
      }),
    onSuccess: () => {
      toast.success("Segnalazione rifiutata.");
      setRejectTarget(null);
      invalidateAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const reports = reportsQuery.data ?? [];
  const pending = reports.filter((report) => report.status === "PENDING");
  const history = reports.filter((report) => report.status === tab);

  const submitApprove = (event: FormEvent) => {
    event.preventDefault();
    if (!approveTarget) {
      return;
    }
    const amountCents = parseEuroToCents(approveForm.amount);
    if (amountCents === null || amountCents <= 0) {
      setAmountError("Inserisci un importo valido maggiore di zero.");
      return;
    }
    setAmountError(null);
    approveMutation.mutate({
      id: approveTarget.id,
      amountCents,
      paidAt: approveForm.paidAt,
      method: approveForm.method,
      notes: approveForm.notes.trim() || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Segnalazioni</h1>
        <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
          Verifica i pagamenti comunicati dai membri e approva o rifiuta le segnalazioni.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Da verificare"
          description={
            reportsQuery.isSuccess
              ? `${pending.length} ${pending.length === 1 ? "segnalazione in attesa" : "segnalazioni in attesa"}`
              : undefined
          }
          action={
            pending.length > 0 ? <span className="badge badge-warning">{pending.length}</span> : null
          }
        />
        {reportsQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-20" />
            ))}
          </CardBody>
        ) : reportsQuery.isError ? (
          <CardBody className="space-y-3">
            <ErrorBanner message={errorMessage(reportsQuery.error)} />
            <Button variant="secondary" size="sm" onClick={() => reportsQuery.refetch()}>
              Riprova
            </Button>
          </CardBody>
        ) : pending.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nessuna segnalazione da verificare"
            description="Quando un membro comunica un pagamento lo troverai qui."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Membro</th>
                  <th className="text-right">Importo</th>
                  <th>Data pagamento</th>
                  <th>Metodo</th>
                  <th>Quota</th>
                  <th>Nota</th>
                  <th className="text-right">Azioni</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <p className="text-sm font-semibold">{report.user?.name ?? "Membro"}</p>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        {report.user?.email ?? "—"}
                      </p>
                    </td>
                    <td className="text-right">
                      <MoneyCell cents={report.amountCents} />
                    </td>
                    <td className="whitespace-nowrap text-xs">{formatDate(report.paidAt)}</td>
                    <td className="whitespace-nowrap text-xs">
                      {PAYMENT_METHOD_LABELS[report.method] ?? report.method}
                    </td>
                    <td className="text-xs">
                      {report.charge?.period?.label ?? "—"}
                    </td>
                    <td className="max-w-[200px] text-xs" style={{ color: "var(--muted)" }}>
                      <span className="line-clamp-2" title={report.note ?? undefined}>
                        {report.note || "—"}
                      </span>
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setApproveTarget(report)}
                          title="Approva"
                          aria-label="Approva segnalazione"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setRejectTarget(report)}
                          title="Rifiuta"
                          aria-label="Rifiuta segnalazione"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Storico"
          description="Segnalazioni già esaminate."
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={buttonClass(tab === "APPROVED" ? "secondary" : "ghost", "sm")}
                onClick={() => setTab("APPROVED")}
              >
                Approvate
              </button>
              <button
                type="button"
                className={buttonClass(tab === "REJECTED" ? "secondary" : "ghost", "sm")}
                onClick={() => setTab("REJECTED")}
              >
                Rifiutate
              </button>
            </div>
          }
        />
        {reportsQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </CardBody>
        ) : reportsQuery.isError ? (
          <CardBody>
            <ErrorBanner message={errorMessage(reportsQuery.error)} />
          </CardBody>
        ) : history.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={tab === "APPROVED" ? "Nessuna approvazione" : "Nessun rifiuto"}
            description="Le segnalazioni esaminate appariranno in questa sezione."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Membro</th>
                  <th className="text-right">Importo</th>
                  <th>Pagamento</th>
                  <th>Metodo</th>
                  <th>Esaminata il</th>
                  <th>Nota admin</th>
                </tr>
              </thead>
              <tbody>
                {history.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <p className="text-sm font-semibold">{report.user?.name ?? "Membro"}</p>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        {report.user?.email ?? "—"}
                      </p>
                    </td>
                    <td className="text-right">
                      <MoneyCell cents={report.amountCents} />
                    </td>
                    <td className="whitespace-nowrap text-xs">{formatDate(report.paidAt)}</td>
                    <td className="whitespace-nowrap text-xs">
                      {PAYMENT_METHOD_LABELS[report.method] ?? report.method}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {formatDate(report.reviewedAt)}
                    </td>
                    <td className="max-w-[240px] text-xs" style={{ color: "var(--muted)" }}>
                      <span className="line-clamp-2" title={report.adminNote ?? undefined}>
                        {report.adminNote || "—"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Approva segnalazione"
        description={
          approveTarget
            ? `${approveTarget.user?.name ?? "Membro"} ha segnalato ${formatMoney(approveTarget.amountCents)}.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setApproveTarget(null)}
              disabled={approveMutation.isPending}
            >
              Annulla
            </Button>
            <Button
              type="submit"
              form="approve-report-form"
              loading={approveMutation.isPending}
            >
              Approva e registra
            </Button>
          </>
        }
      >
        <form id="approve-report-form" className="space-y-4" onSubmit={submitApprove}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Importo (€)"
              htmlFor="approve-amount"
              error={amountError ?? undefined}
            >
              <Input
                id="approve-amount"
                inputMode="decimal"
                value={approveForm.amount}
                onChange={(event) =>
                  setApproveForm((previous) => ({ ...previous, amount: event.target.value }))
                }
              />
            </Field>
            <Field label="Data pagamento" htmlFor="approve-date">
              <Input
                id="approve-date"
                type="date"
                value={approveForm.paidAt}
                onChange={(event) =>
                  setApproveForm((previous) => ({ ...previous, paidAt: event.target.value }))
                }
              />
            </Field>
          </div>
          <Field label="Metodo" htmlFor="approve-method">
            <Select
              id="approve-method"
              value={approveForm.method}
              onChange={(event) =>
                setApproveForm((previous) => ({
                  ...previous,
                  method: event.target.value as PaymentMethod,
                }))
              }
            >
              {METHODS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Note (opzionale)" htmlFor="approve-notes">
            <Textarea
              id="approve-notes"
              rows={2}
              value={approveForm.notes}
              onChange={(event) =>
                setApproveForm((previous) => ({ ...previous, notes: event.target.value }))
              }
            />
          </Field>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Approvando la segnalazione viene creato un pagamento e le quote del membro vengono
            aggiornate.
          </p>
        </form>
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Rifiuta segnalazione"
        description={
          rejectTarget
            ? `La segnalazione di ${rejectTarget.user?.name ?? "membro"} verrà rifiutata.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setRejectTarget(null)}
              disabled={rejectMutation.isPending}
            >
              Annulla
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (rejectTarget) {
                  rejectMutation.mutate({
                    id: rejectTarget.id,
                    adminNote: adminNote.trim() || undefined,
                  });
                }
              }}
              loading={rejectMutation.isPending}
            >
              Rifiuta segnalazione
            </Button>
          </>
        }
      >
        <Field
          label="Nota per il membro (opzionale)"
          htmlFor="reject-note"
          hint="Verrà inclusa nell'email di rifiuto."
        >
          <Textarea
            id="reject-note"
            rows={3}
            value={adminNote}
            onChange={(event) => setAdminNote(event.target.value)}
            placeholder="Es. importo non corrispondente o pagamento non ricevuto."
          />
        </Field>
      </Modal>
    </div>
  );
}
