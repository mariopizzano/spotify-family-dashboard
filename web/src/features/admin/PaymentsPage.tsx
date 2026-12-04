import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Download, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { apiDelete, apiGet, buildQuery } from "../../api/client";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Select,
  Skeleton,
  buttonClass,
  useToast,
} from "../../components/ui";
import { formatDate } from "../../lib/format";
import type { Paginated, Payment, PaymentMethod } from "../../types";
import { useMembers } from "./hooks";
import {
  PAYMENT_METHOD_LABELS,
  errorMessage,
  paymentsExportUrl,
} from "./lib";
import {
  ConfirmDialog,
  MemberSelect,
  MoneyCell,
  Pagination,
  PaymentFormModal,
} from "./components";

const PAGE_SIZE = 20;
const METHODS: PaymentMethod[] = ["BANK", "CASH", "OTHER"];

export function PaymentsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const membersQuery = useMembers();
  const [userId, setUserId] = useState("");
  const [method, setMethod] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);

  useEffect(() => {
    setPage(1);
  }, [userId, method, from, to]);

  const filters = {
    userId: userId || undefined,
    method: method || undefined,
    from: from || undefined,
    to: to || undefined,
  };

  const paymentsQuery = useQuery({
    queryKey: ["payments", filters, page],
    queryFn: () =>
      apiGet<Paginated<Payment>>(
        `/payments${buildQuery({ ...filters, page, pageSize: PAGE_SIZE })}`,
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/payments/${id}`),
    onSuccess: () => {
      toast.success("Pagamento eliminato e quote ricalcolate.");
      setDeleteTarget(null);
      for (const key of ["payments", "members", "periods", "period", "charges", "dashboard"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const members = membersQuery.data ?? [];
  const payments = paymentsQuery.data?.items ?? [];
  const total = paymentsQuery.data?.total ?? 0;
  const hasFilters = Boolean(userId || method || from || to);

  const resetFilters = () => {
    setUserId("");
    setMethod("");
    setFrom("");
    setTo("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Pagamenti</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            Storico incassi, metodi e allocazione automatica sulle quote.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={paymentsExportUrl(filters)}
            className={buttonClass("secondary")}
            download
          >
            <Download className="h-4 w-4" />
            Esporta CSV
          </a>
          <Button onClick={() => setFormOpen(true)}>
            <CreditCard className="h-4 w-4" />
            Registra pagamento
          </Button>
        </div>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Membro" htmlFor="payments-member">
              <MemberSelect
                id="payments-member"
                members={members}
                value={userId}
                onChange={setUserId}
                includeAll
                allLabel="Tutti i membri"
                disabled={membersQuery.isLoading}
              />
            </Field>
            <Field label="Metodo" htmlFor="payments-method">
              <Select
                id="payments-method"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                <option value="">Tutti</option>
                {METHODS.map((value) => (
                  <option key={value} value={value}>
                    {PAYMENT_METHOD_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Dal" htmlFor="payments-from">
              <Input
                id="payments-from"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </Field>
            <Field label="Al" htmlFor="payments-to">
              <Input
                id="payments-to"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </Field>
          </div>
          {membersQuery.isError ? (
            <ErrorBanner message="Impossibile caricare l'elenco dei membri per il filtro." />
          ) : null}
          {hasFilters ? (
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Azzera filtri
              </Button>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Movimenti"
          description={paymentsQuery.isSuccess ? `${total} pagamenti` : undefined}
        />
        {paymentsQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </CardBody>
        ) : paymentsQuery.isError ? (
          <CardBody className="space-y-3">
            <ErrorBanner message={errorMessage(paymentsQuery.error)} />
            <Button variant="secondary" size="sm" onClick={() => paymentsQuery.refetch()}>
              Riprova
            </Button>
          </CardBody>
        ) : payments.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title={hasFilters ? "Nessun pagamento trovato" : "Nessun pagamento"}
            description={
              hasFilters
                ? "Prova a cambiare i filtri o l'intervallo di date."
                : "Registra il primo incasso per iniziare."
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={resetFilters}>
                  Azzera filtri
                </Button>
              ) : (
                <Button onClick={() => setFormOpen(true)}>
                  <CreditCard className="h-4 w-4" />
                  Registra pagamento
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Membro</th>
                    <th className="text-right">Importo</th>
                    <th>Metodo</th>
                    <th>Riferimento</th>
                    <th>Quote</th>
                    <th className="text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => {
                    const periodLabels = [
                      ...new Set(
                        (payment.allocations ?? [])
                          .map((allocation) => allocation.charge?.period?.label)
                          .filter((label): label is string => Boolean(label)),
                      ),
                    ];
                    return (
                      <tr key={payment.id}>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(payment.paidAt)}
                        </td>
                        <td>
                          <p className="text-sm font-semibold">
                            {payment.user?.name ?? "Membro"}
                          </p>
                          <p className="text-xs" style={{ color: "var(--muted)" }}>
                            {payment.user?.email ?? "—"}
                          </p>
                        </td>
                        <td className="text-right">
                          <MoneyCell cents={payment.amountCents} />
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                        </td>
                        <td className="max-w-[180px] truncate text-xs" style={{ color: "var(--muted)" }}>
                          {payment.reference || "—"}
                        </td>
                        <td>
                          {periodLabels.length === 0 ? (
                            <span className="text-xs" style={{ color: "var(--muted)" }}>
                              Non allocato
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {periodLabels.map((label) => (
                                <span key={label} className="badge badge-neutral">
                                  {label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="flex justify-end">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(payment)}
                              title="Elimina pagamento"
                              aria-label={`Elimina pagamento del ${formatDate(payment.paidAt)}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <CardBody className="border-t" style={{ borderColor: "var(--border)" }}>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPageChange={setPage}
              />
            </CardBody>
          </>
        )}
      </Card>

      <PaymentFormModal open={formOpen} onClose={() => setFormOpen(false)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
        loading={deleteMutation.isPending}
        title="Eliminare il pagamento?"
        description={
          deleteTarget
            ? `Il pagamento di ${formatDate(deleteTarget.paidAt)} verrà eliminato e le quote ricalcolate. L'operazione non può essere annullata.`
            : undefined
        }
        confirmLabel="Elimina"
      />
    </div>
  );
}
