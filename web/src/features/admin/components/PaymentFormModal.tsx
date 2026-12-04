import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { apiPost } from "../../../api/client";
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from "../../../components/ui";
import { formatMoney, todayInputValue } from "../../../lib/format";
import type { Payment, PaymentMethod } from "../../../types";
import { useMembers, usePeriods } from "../hooks";
import {
  PAYMENT_METHOD_LABELS,
  centsToEuroInput,
  errorMessage,
  parseEuroToCents,
} from "../lib";
import { MemberSelect } from "./MemberSelect";

const METHODS: PaymentMethod[] = ["BANK", "CASH", "OTHER"];

interface PaymentFormState {
  userId: string;
  periodId: string;
  amount: string;
  paidAt: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
}

export function PaymentFormModal({
  open,
  onClose,
  initialUserId,
  initialAmountCents,
  initialPeriodId,
}: {
  open: boolean;
  onClose: () => void;
  initialUserId?: string;
  initialAmountCents?: number;
  initialPeriodId?: string;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const membersQuery = useMembers();
  const periodsQuery = usePeriods();
  const [form, setForm] = useState<PaymentFormState>({
    userId: "",
    periodId: "",
    amount: "",
    paidAt: todayInputValue(),
    method: "BANK",
    reference: "",
    notes: "",
  });
  const [errors, setErrors] = useState<{ userId?: string; amount?: string }>({});
  const [unallocatedCents, setUnallocatedCents] = useState<number | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setForm({
      userId: initialUserId ?? "",
      periodId: initialPeriodId ?? "",
      amount:
        initialAmountCents !== undefined && initialAmountCents > 0
          ? centsToEuroInput(initialAmountCents)
          : "",
      paidAt: todayInputValue(),
      method: "BANK",
      reference: "",
      notes: "",
    });
    setErrors({});
    setUnallocatedCents(null);
  }, [open, initialUserId, initialAmountCents, initialPeriodId]);

  const mutation = useMutation({
    mutationFn: (payload: {
      userId: string;
      periodId?: string;
      amountCents: number;
      paidAt: string;
      method: PaymentMethod;
      reference?: string;
      notes?: string;
    }) => apiPost<{ payment: Payment; unallocatedCents: number }>("/payments", payload),
    onSuccess: (result) => {
      for (const key of [
        "payments",
        "members",
        "periods",
        "period",
        "charges",
        "dashboard",
        "reports",
      ]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success("Pagamento registrato.");
      if (result.unallocatedCents > 0) {
        setUnallocatedCents(result.unallocatedCents);
        toast.info(
          `${formatMoney(result.unallocatedCents)} non sono stati allocati ad alcuna quota.`,
        );
      } else {
        onClose();
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const update = <K extends keyof PaymentFormState>(key: K, value: PaymentFormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: { userId?: string; amount?: string } = {};
    const amountCents = parseEuroToCents(form.amount);

    if (!form.userId) {
      nextErrors.userId = "Seleziona il membro.";
    }
    if (amountCents === null || amountCents <= 0) {
      nextErrors.amount = "Inserisci un importo valido maggiore di zero.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || amountCents === null) {
      return;
    }

    mutation.mutate({
      userId: form.userId,
      periodId: form.periodId || undefined,
      amountCents,
      paidAt: form.paidAt,
      method: form.method,
      reference: form.reference.trim() || undefined,
      notes: form.notes.trim() || undefined,
    });
  };

  const members = membersQuery.data ?? [];
  const periods = periodsQuery.data ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registra pagamento"
      description="Scegli il periodo da saldare: la sua quota viene pagata per prima, il resto va alle quote più vecchie."
      footer={
        unallocatedCents !== null ? (
          <Button onClick={onClose}>Chiudi</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
              Annulla
            </Button>
            <Button type="submit" form="payment-form" loading={mutation.isPending}>
              Registra pagamento
            </Button>
          </>
        )
      }
    >
      {unallocatedCents !== null ? (
        <div className="space-y-3">
          <div
            className="flex items-start gap-3 rounded-xl px-4 py-3 text-sm"
            style={{
              background: "var(--warning-bg)",
              border: "1px solid var(--warning-border)",
              color: "var(--warning)",
            }}
            role="status"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Pagamento registrato con eccedenza.</p>
              <p className="mt-1">
                {formatMoney(unallocatedCents)} non sono stati allocati ad alcuna quota. Il
                membro risulta in credito.
              </p>
            </div>
          </div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Puoi chiudere la finestra: il pagamento è già stato salvato.
          </p>
        </div>
      ) : (
        <form id="payment-form" className="space-y-4" onSubmit={submit}>
          {membersQuery.isError ? (
            <ErrorBanner message="Impossibile caricare l'elenco dei membri." />
          ) : null}

          <Field label="Membro" htmlFor="payment-member" error={errors.userId}>
            <MemberSelect
              id="payment-member"
              members={members}
              value={form.userId}
              onChange={(value) => update("userId", value)}
              disabled={membersQuery.isLoading}
            />
          </Field>

          <Field
            label="Periodo (opzionale)"
            htmlFor="payment-period"
            hint="Senza selezione il pagamento viene allocato alle quote più vecchie."
          >
            <Select
              id="payment-period"
              value={form.periodId}
              onChange={(event) => update("periodId", event.target.value)}
              disabled={periodsQuery.isLoading}
            >
              <option value="">Automatico — più vecchio prima</option>
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.label}
                  {period.status === "CLOSED" ? " (chiuso)" : ""}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Importo (€)"
              htmlFor="payment-amount"
              error={errors.amount}
              hint="Puoi usare la virgola, es. 12,50."
            >
              <Input
                id="payment-amount"
                inputMode="decimal"
                value={form.amount}
                onChange={(event) => update("amount", event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Data pagamento" htmlFor="payment-date">
              <Input
                id="payment-date"
                type="date"
                value={form.paidAt}
                onChange={(event) => update("paidAt", event.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Metodo" htmlFor="payment-method">
              <Select
                id="payment-method"
                value={form.method}
                onChange={(event) => update("method", event.target.value as PaymentMethod)}
              >
                {METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Riferimento (opzionale)" htmlFor="payment-reference">
              <Input
                id="payment-reference"
                value={form.reference}
                onChange={(event) => update("reference", event.target.value)}
                placeholder="CRO, causale…"
              />
            </Field>
          </div>

          <Field label="Note (opzionale)" htmlFor="payment-notes">
            <Textarea
              id="payment-notes"
              rows={2}
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </Field>
        </form>
      )}
    </Modal>
  );
}
