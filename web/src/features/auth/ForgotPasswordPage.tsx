import { ArrowLeft, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiPost } from "../../api/client";
import { Button, Field, Input } from "../../components/ui";
import { AuthLayout } from "./components/AuthLayout";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await apiPost<void>("/auth/forgot-password", { email: email.trim() });
    } catch {
      // The endpoint never reveals whether the address exists: show the same
      // confirmation even when the request fails.
    } finally {
      setSubmitting(false);
      setSent(true);
    }
  };

  return (
    <AuthLayout
      eyebrow="Recupero accesso"
      title={sent ? "Controlla la tua email" : "Password dimenticata"}
      subtitle={
        sent
          ? "Abbiamo preso in carico la richiesta."
          : "Inserisci l'email del tuo account e ti invieremo un link per reimpostare la password."
      }
      footer={
        <p>
          Ricordi la password?{" "}
          <Link
            to="/login"
            className="font-semibold hover:underline"
            style={{ color: "var(--brand-strong)" }}
          >
            Torna al login
          </Link>
        </p>
      }
    >
      {sent ? (
        <div className="space-y-5">
          <div
            className="flex flex-col items-center rounded-2xl px-5 py-7 text-center"
            style={{
              background: "var(--success-bg)",
              border: "1px solid var(--success-border)",
            }}
          >
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl"
              style={{ background: "var(--surface)", color: "var(--success)" }}
              aria-hidden="true"
            >
              <MailCheck className="h-6 w-6" />
            </span>
            <p className="mt-4 text-sm font-semibold">Richiesta inviata</p>
            <p className="mt-1 max-w-xs text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Se l&apos;indirizzo esiste, riceverai un&apos;email con il link per reimpostare la
              password.
            </p>
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setSent(false);
                setEmail("");
              }}
            >
              Usa un&apos;altra email
            </Button>
            <Link to="/login" className="btn btn-ghost w-full">
              <ArrowLeft className="h-4 w-4" />
              Torna al login
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field
            label="Email"
            htmlFor="forgot-email"
            hint="Ti invieremo un link valido per impostare una nuova password."
          >
            <Input
              id="forgot-email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              placeholder="nome@esempio.it"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoFocus
            />
          </Field>

          <Button type="submit" className="w-full" size="lg" loading={submitting}>
            Invia link di recupero
          </Button>

          <Link to="/login" className="btn btn-ghost w-full">
            <ArrowLeft className="h-4 w-4" />
            Torna al login
          </Link>
        </form>
      )}
    </AuthLayout>
  );
}
