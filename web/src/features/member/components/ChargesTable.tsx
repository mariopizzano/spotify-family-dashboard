import { Send } from "lucide-react";
import { Button, ChargeBadge } from "../../../components/ui";
import { formatDate, formatMoney } from "../../../lib/format";
import type { Charge } from "../../../types";

export function ChargesTable({
  charges,
  onReport,
}: {
  charges: Charge[];
  onReport?: (charge: Charge) => void;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Periodo</th>
            <th>Importo</th>
            <th>Pagato</th>
            <th>Scadenza</th>
            <th>Stato</th>
            {onReport ? <th className="text-right">Azione</th> : null}
          </tr>
        </thead>
        <tbody>
          {charges.map((charge) => {
            const canReport = charge.status === "PENDING" || charge.status === "PARTIAL";
            return (
              <tr key={charge.id}>
                <td className="font-semibold">
                  {charge.period?.label ?? formatDate(charge.dueDate)}
                </td>
                <td className="money">{formatMoney(charge.amountCents)}</td>
                <td
                  className="money"
                  style={{ color: charge.paidCents > 0 ? "var(--success)" : "var(--muted)" }}
                >
                  {formatMoney(charge.paidCents)}
                </td>
                <td>{formatDate(charge.dueDate)}</td>
                <td>
                  <ChargeBadge status={charge.status} />
                </td>
                {onReport ? (
                  <td className="text-right">
                    {canReport ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onReport(charge)}
                        aria-label={`Segnala il pagamento della quota ${
                          charge.period?.label ?? formatDate(charge.dueDate)
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Segnala
                      </Button>
                    ) : (
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        —
                      </span>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
