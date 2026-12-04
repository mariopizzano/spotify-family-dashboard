import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, ApiError } from "../../../api/client";
import { useAuth } from "../../../auth/AuthProvider";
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
import { formatDate, formatMoney, todayInputValue } from "../../../lib/format";
import type { Charge, MeSummary, PaymentMethod, PaymentReport } from "../../../types";
import { paymentMethodLabel } from "./paymentLabels";

interface ReportPayload {
  amountCents: number;
  paidAt: string;
  method: PaymentMethod;
  chargeId?: string;
  note?: string;
}

function centsToInput(cents: number): string {
  return (Math.max(0, cents) / 100).toFixed(2);
}

function parseAmountToCents(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) {
    return null;
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const cents = Math.round(parsed * 100);
  return cents > 0 ? cents : null;
}

function residualCents(charge: Charge): number {
  return Math.max(0, charge.amountCents - charge.paidCents);
}

export function ReportPaymentModal({
  open,
  onClose,
  summary,
  initialChargeId,
}: {
  open: boolean;
  onClose: () => void;
  summary: MeSummary;
  initialChargeId?: string | null;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const toast = useToast();

  const payableCharges = useMemo(
    () =>
      summary.charges
        .filter(
          (charge) =>
            !charge.waived &&
            (charge.status === "PENDING" || charge.status === "PARTIAL"),
        )
        .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()),
    [summary.charges],
  );

  const preselectedCharge = initialChargeId
    ? payableCharges.find((charge) => charge.id === initialChargeId)
    : undefined;
  const defaultChargeId = preselectedCharge?.id ?? "";
  const defaultAmountCents =
    preselectedCharge && residualCents(preselectedCharge) > 0
      ? residualCents(preselectedCharge)
      : Math.max(0, summary.outstandingCents);

  const enabledMethods = useMemo<PaymentMethod[]>(() => {
    const methods: PaymentMethod[] = [];
    if (summary.payment.bankEnabled) {
      methods.push("BANK");
    }
    if (summary.payment.cashEnabled) {
      methods.push("CASH");
    }
    methods.push("OTHER");
    return methods;
  }, [summary.payment.bankEnabled, summary.payment.cashEnabled]);

  const defaultMethod = enabledMethods[0] ?? "OTHER";

  const [amount, setAmount] = useState(centsToInput(defaultAmountCents));
  const [paidAt, setPaidAt] = useState(todayInputValue());
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod);
  const [chargeId, setChargeId] = useState(defaultChargeId);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setAmount(centsToInput(defaultAmountCents));
    setPaidAt(todayInputValue());
    setMethod(defaultMethod);
    setChargeId(defaultChargeId);
    setNote("");
    setFormError(null);
  }, [open, defaultAmountCents, defaultChargeId, defaultMethod]);

  const mutation = useMutation({
    mutationFn: (payload: ReportPayload) =>
      apiPost<{ report: PaymentReport }>("/me/reports", payload),
    onSuccess: () => {
      toast.success("Segnalazione inviata, in attesa di conferma");
      void queryClient.invalidateQueries({ queryKey: ["me-summary"] });
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        navigate("/login", { replace: true });
        return;
      }
      setFormError(
        error instanceof ApiError
          ? error.message
          : "Invio non riuscito. Riprova tra qualche istante.",
      );
    },
  });

  const close = () => {
    if (!mutation.isPending) {
      onClose();
    }
  };

  const handleChargeChange = (value: string) => {
    setChargeId(value);
    const selected = payableCharges.find((charge) => charge.id === value);
    if (selected && residualCents(selected) > 0) {
      setAmount(centsToInput(residualCents(selected)));
    } else if (!selected) {
      setAmount(centsToInput(Math.max(0, summary.outstandingCents)));
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) {
      return;
    }
    setFormError(null);

    const amountCents = parseAmountToCents(amount);
    if (amountCents === null) {
      setFormError("Inserisci un importo maggiore di zero.");
      return;
    }
    if (!paidAt) {
      setFormError("Indica la data del pagamento.");
      return;
    }

    mutation.mutate({
      amountCents,
      paidAt,
      method,
      ...(chargeId ? { chargeId } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Segnala un pagamento"
      description="L'amministratore controllerà la segnalazione e registrerà il pagamento."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={mutation.isPending}>
            Annulla
          </Button>
          <Button
            type="submit"
            form="report-payment-form"
            loading={mutation.isPending}
          >
            <Send className="h-4 w-4" />
            Invia segnalazione
          </Button>
        </>
      }
    >
      <form id="report-payment-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? <ErrorBanner message={formError} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Importo (€)"
            htmlFor="report-amount"
            hint={`Saldo attuale: ${formatMoney(summary.outstandingCents)}`}
          >
            <Input
              id="report-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              placeholder="0,00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </Field>

          <Field label="Data del pagamento" htmlFor="report-paid-at">
            <Input
              id="report-paid-at"
              type="date"
              max={todayInputValue()}
              value={paidAt}
              onChange={(event) => setPaidAt(event.target.value)}
              required
            />
          </Field>

          <Field label="Metodo" htmlFor="report-method">
            <Select
              id="report-method"
              value={method}
              onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            >
              {enabledMethods.map((item) => (
                <option key={item} value={item}>
                  {paymentMethodLabel(item)}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Quota (opzionale)" htmlFor="report-charge">
            <Select
              id="report-charge"
              value={chargeId}
              onChange={(event) => handleChargeChange(event.target.value)}
            >
              <option value="">Nessuna quota specifica</option>
              {payableCharges.map((charge) => (
                <option key={charge.id} value={charge.id}>
                  {`${charge.period?.label ?? formatDate(charge.dueDate)} · ${formatMoney(
                    residualCents(charge),
                  )} residui`}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Nota (opzionale)"
          htmlFor="report-note"
          hint="Aggiungi un riferimento, ad esempio il nome del bonifico."
        >
          <Textarea
            id="report-note"
            rows={3}
            maxLength={500}
            placeholder="Es. Bonifico del 12/12, causale quota dicembre"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
