import { ReportBadge } from "../../../components/ui";
import { formatDate, formatDateTime, formatMoney } from "../../../lib/format";
import type { PaymentReport } from "../../../types";
import { paymentMethodLabel } from "./paymentLabels";

export function ReportsTable({ reports }: { reports: PaymentReport[] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Inviata</th>
            <th>Pagamento</th>
            <th>Importo</th>
            <th>Metodo</th>
            <th>Quota</th>
            <th>Stato</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((report) => (
            <tr key={report.id}>
              <td className="text-xs" style={{ color: "var(--muted)" }}>
                {formatDateTime(report.createdAt)}
              </td>
              <td>{formatDate(report.paidAt)}</td>
              <td className="money font-semibold">{formatMoney(report.amountCents)}</td>
              <td>{paymentMethodLabel(report.method)}</td>
              <td>{report.charge?.period?.label ?? "—"}</td>
              <td>
                <ReportBadge status={report.status} />
              </td>
              <td className="max-w-[260px] text-xs" style={{ color: "var(--muted)" }}>
                <p>{report.note ?? "—"}</p>
                {report.adminNote ? (
                  <p className="mt-1">
                    <span className="font-semibold" style={{ color: "var(--text-soft)" }}>
                      Admin:
                    </span>{" "}
                    {report.adminNote}
                  </p>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
