import { CircleAlert, Info } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiGet, ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button, ErrorBanner, Field, Input } from "../../components/ui";
import type { RegistrationInfo, Role } from "../../types";
import { AuthLayout } from "./components/AuthLayout";
import { PasswordInput } from "./components/PasswordInput";

const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password", "/invite"];

function homeForRole(role: Role): string {
  return role === "ADMIN" ? "/" : "/me";
}

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Email o password non corretti. Controlla i dati e riprova.";
    }
    if (error.status === 429) {
      return "Troppi tentativi di accesso. Attendi qualche minuto e riprova.";
    }
  }
  return "Accesso non riuscito. Riprova tra qualche istante.";
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const registrationQuery = useQuery({
    queryKey: ["registration-status"],
    queryFn: () => apiGet<RegistrationInfo>("/auth/registration"),
  });

  const requestedFrom = (location.state as { from?: string } | null)?.from;
  const redirectFrom =
    requestedFrom && requestedFrom.startsWith("/") && !AUTH_ROUTES.includes(requestedFrom)
      ? requestedFrom
      : null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      navigate(redirectFrom ?? homeForRole(user.role), { replace: true });
    } catch (submitError) {
      setError(loginErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Area riservata"
      title="Accedi"
      subtitle="Entra per vedere la tua situazione, le quote e i pagamenti del gruppo famiglia."
      footer={
        <>
          <p>Accesso riservato ai membri del gruppo famiglia.</p>
          {registrationQuery.data?.open ? (
            <p className="mt-1">
              Non hai un account?{" "}
              <Link
                to="/register"
                className="font-semibold hover:underline"
                style={{ color: "var(--brand-strong)" }}
              >
                Registrati
              </Link>
            </p>
          ) : null}
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {redirectFrom ? (
          <div
            className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm"
            style={{
              background: "var(--info-bg)",
              border: "1px solid var(--info-border)",
              color: "var(--info)",
            }}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>Effettua l&apos;accesso per continuare.</p>
          </div>
        ) : null}

        {error ? <ErrorBanner message={error} /> : null}

        <Field label="Email" htmlFor="login-email">
          <Input
            id="login-email"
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

        <PasswordInput
          label="Password"
          id="login-password"
          name="password"
          autoComplete="current-password"
          placeholder="La tua password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={
            <Link
              to="/forgot-password"
              className="font-semibold hover:underline"
              style={{ color: "var(--brand-strong)" }}
            >
              Password dimenticata?
            </Link>
          }
          required
        />

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Accedi
        </Button>

        <p
          className="flex items-start gap-2 rounded-xl px-3.5 py-3 text-xs leading-relaxed"
          style={{ background: "var(--surface-2)", color: "var(--muted)" }}
        >
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {registrationQuery.data?.open
              ? "Le registrazioni sono aperte: puoi creare il tuo account dal link qui sotto."
              : "Gli account sono creati dall'amministratore. Se non hai ancora attivato il tuo, usa il link ricevuto via email."}
          </span>
        </p>
      </form>
    </AuthLayout>
  );
}
