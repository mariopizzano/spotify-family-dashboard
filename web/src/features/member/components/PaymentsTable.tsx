import { Badge } from "../../../components/ui";
import { formatDate, formatMoney } from "../../../lib/format";
import type { Payment } from "../../../types";
import { paymentMethodLabel } from "./paymentLabels";

export function PaymentsTable({ payments }: { payments: Payment[] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Importo</th>
            <th>Metodo</th>
            <th>Riferimento</th>
            <th>Note</th>
            <th>Quote</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => {
            const periods = (payment.allocations ?? [])
              .map((allocation) => allocation.charge?.period?.label)
              .filter((label): label is string => Boolean(label));

            return (
              <tr key={payment.id}>
                <td>{formatDate(payment.paidAt)}</td>
                <td className="money font-semibold">{formatMoney(payment.amountCents)}</td>
                <td>
                  <Badge tone="neutral">{paymentMethodLabel(payment.method)}</Badge>
                </td>
                <td className="text-xs" style={{ color: "var(--muted)" }}>
                  {payment.reference ?? "—"}
                </td>
                <td className="max-w-[220px] text-xs" style={{ color: "var(--muted)" }}>
                  {payment.notes ?? "—"}
                </td>
                <td>
                  {periods.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {periods.map((label, index) => (
                        <Badge key={`${payment.id}-${label}-${index}`} tone="brand">
                          {label}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      —
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
