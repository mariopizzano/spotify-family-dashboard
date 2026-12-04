import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { apiGet, buildQuery } from "../../api/client";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmailStatusBadge,
  EmptyState,
  ErrorBanner,
  Field,
  Select,
  Skeleton,
} from "../../components/ui";
import { formatDateTime } from "../../lib/format";
import type { EmailLogEntry, EmailStatus, EmailType, Paginated } from "../../types";
import { EMAIL_TYPE_LABELS, errorMessage } from "./lib";
import { Pagination } from "./components";

const PAGE_SIZE = 25;

const EMAIL_TYPES = Object.keys(EMAIL_TYPE_LABELS) as EmailType[];
const EMAIL_STATUSES: EmailStatus[] = ["QUEUED", "SENT", "FAILED"];

const STATUS_LABELS: Record<EmailStatus, string> = {
  QUEUED: "In coda",
  SENT: "Inviata",
  FAILED: "Errore",
};

export function EmailLogPage() {
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [type, status]);

  const logQuery = useQuery({
    queryKey: ["mail-log", type, status, page],
    queryFn: () =>
      apiGet<Paginated<EmailLogEntry>>(
        `/mail/log${buildQuery({
          type: type || undefined,
          status: status || undefined,
          page,
          pageSize: PAGE_SIZE,
        })}`,
      ),
  });

  const entries = logQuery.data?.items ?? [];
  const total = logQuery.data?.total ?? 0;
  const hasFilters = Boolean(type || status);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Email</h1>
        <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
          Registro delle comunicazioni inviate ai membri: inviti, solleciti e conferme.
        </p>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Tipo" htmlFor="email-type">
              <Select
                id="email-type"
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                <option value="">Tutti i tipi</option>
                {EMAIL_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {EMAIL_TYPE_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Stato" htmlFor="email-status">
              <Select
                id="email-status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">Tutti gli stati</option>
                {EMAIL_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {STATUS_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {hasFilters ? (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setType("");
                  setStatus("");
                }}
              >
                Azzera filtri
              </Button>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Registro invii"
          description={logQuery.isSuccess ? `${total} email` : undefined}
        />
        {logQuery.isLoading ? (
          <CardBody className="space-y-3">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </CardBody>
        ) : logQuery.isError ? (
          <CardBody className="space-y-3">
            <ErrorBanner message={errorMessage(logQuery.error)} />
            <Button variant="secondary" size="sm" onClick={() => logQuery.refetch()}>
              Riprova
            </Button>
          </CardBody>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={Mail}
            title={hasFilters ? "Nessuna email trovata" : "Nessuna email inviata"}
            description={
              hasFilters
                ? "Prova a cambiare tipo o stato."
                : "Le comunicazioni inviate compariranno in questo registro."
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setType("");
                    setStatus("");
                  }}
                >
                  Azzera filtri
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Destinatario</th>
                    <th>Utente</th>
                    <th>Tipo</th>
                    <th>Oggetto</th>
                    <th>Stato</th>
                    <th>Errore</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap text-xs">
                        {formatDateTime(entry.sentAt ?? entry.createdAt)}
                      </td>
                      <td className="max-w-[180px] truncate text-xs">{entry.to}</td>
                      <td className="text-xs">
                        {entry.user ? (
                          <>
                            <p className="text-sm font-semibold">{entry.user.name}</p>
                            <p style={{ color: "var(--muted)" }}>{entry.user.email}</p>
                          </>
                        ) : (
                          <span style={{ color: "var(--muted)" }}>—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs">
                        {EMAIL_TYPE_LABELS[entry.type] ?? entry.type}
                      </td>
                      <td className="max-w-[260px] text-xs">
                        <span className="line-clamp-2" title={entry.subject}>
                          {entry.subject}
                        </span>
                      </td>
                      <td>
                        <EmailStatusBadge status={entry.status} />
                      </td>
                      <td className="max-w-[220px] text-xs" style={{ color: "var(--danger)" }}>
                        <span className="line-clamp-2" title={entry.error ?? undefined}>
                          {entry.error || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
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
    </div>
  );
}
