import { Link } from "react-router-dom";
import { Music2 } from "lucide-react";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <span
        className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ background: "var(--brand)", color: "var(--brand-contrast)" }}
      >
        <Music2 className="h-7 w-7" />
      </span>
      <h1 className="text-2xl font-extrabold">Pagina non trovata</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
        Il link che hai aperto non esiste o è stato spostato.
      </p>
      <Link to="/" className="btn btn-primary mt-5">
        Torna alla dashboard
      </Link>
    </div>
  );
}
