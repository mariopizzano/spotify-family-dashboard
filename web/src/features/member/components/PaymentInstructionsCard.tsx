import { Banknote, Check, Copy, Info, Landmark } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardBody, CardHeader, useToast } from "../../../components/ui";
import type { PaymentInfoPublic } from "../../../types";

function formatIban(value: string): string {
  return value.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

export function PaymentInstructionsCard({ payment }: { payment: PaymentInfoPublic }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const iban = payment.iban?.trim() ?? "";
  const canCopy = payment.bankEnabled && iban.length > 0;

  const handleCopy = async () => {
    if (!canCopy) {
      return;
    }
    try {
      await navigator.clipboard.writeText(iban.replace(/\s+/g, ""));
      setCopied(true);
      toast.success("IBAN copiato negli appunti");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Impossibile copiare l'IBAN. Copialo manualmente.");
    }
  };

  const hasInstructions =
    (payment.bankEnabled && (iban || payment.accountHolder)) ||
    payment.cashEnabled ||
    Boolean(payment.paymentInstructions);

  return (
    <Card>
      <CardHeader
        title="Come pagare"
        description={`Istruzioni per versare la quota del piano ${payment.planName}.`}
      />
      <CardBody className="space-y-4">
        {!hasInstructions ? (
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Le istruzioni di pagamento non sono ancora disponibili. Contatta
            l&apos;amministratore del gruppo famiglia.
          </p>
        ) : null}

        {payment.bankEnabled ? (
          <div className="panel p-4">
            <div className="flex items-start gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "var(--surface-3)", color: "var(--brand-strong)" }}
                aria-hidden="true"
              >
                <Landmark className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Bonifico bancario</p>
                {payment.accountHolder ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    Intestatario: <span style={{ color: "var(--text-soft)" }}>{payment.accountHolder}</span>
                  </p>
                ) : null}

                <div className="mt-3">
                  <p
                    className="text-[11px] font-bold uppercase tracking-[0.1em]"
                    style={{ color: "var(--muted)" }}
                  >
                    IBAN
                  </p>
                  {iban ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <code
                        className="money break-all rounded-lg px-2.5 py-1.5 text-sm"
                        style={{
                          background: "var(--bg-soft)",
                          border: "1px solid var(--border)",
                          letterSpacing: "0.03em",
                        }}
                      >
                        {formatIban(iban)}
                      </code>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleCopy}
                        aria-label="Copia IBAN"
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5" style={{ color: "var(--success)" }} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copied ? "Copiato" : "Copia"}
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm" style={{ color: "var(--warning)" }}>
                      IBAN non ancora configurato. Chiedilo all&apos;amministratore.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {payment.cashEnabled ? (
          <div className="panel p-4">
            <div className="flex items-start gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "var(--surface-3)", color: "var(--warning)" }}
                aria-hidden="true"
              >
                <Banknote className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-bold">In contanti</p>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                  Consegna la somma all&apos;amministratore del gruppo famiglia. Dopo aver
                  pagato, registra la segnalazione dall&apos;app.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {payment.paymentInstructions ? (
          <div
            className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm"
            style={{
              background: "var(--info-bg)",
              border: "1px solid var(--info-border)",
              color: "var(--info)",
            }}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="whitespace-pre-line">{payment.paymentInstructions}</p>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
