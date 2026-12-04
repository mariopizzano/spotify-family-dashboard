import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiGet, apiPost, ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button, ErrorBanner, Field, Input, Spinner } from "../../components/ui";
import type { RegistrationInfo, User } from "../../types";
import { AuthLayout } from "./components/AuthLayout";
import { PasswordInput } from "./components/PasswordInput";

function registerErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return "Le registrazioni sono chiuse. Contatta l'amministratore del gruppo famiglia.";
    }
    if (error.status === 409) {
      return "Esiste già un account con questa email. Prova ad accedere.";
    }
    if (error.status === 429) {
      return "Troppi tentativi. Attendi qualche minuto e riprova.";
    }
    if (error.status === 400) {
      return error.message || "Controlla i dati inseriti.";
    }
  }
  return "Registrazione non riuscita. Riprova tra qualche istante.";
}

export function RegisterPage() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const statusQuery = useQuery({
    queryKey: ["registration-status"],
    queryFn: () => apiGet<RegistrationInfo>("/auth/registration"),
  });

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);

    if (name.trim().length < 2) {
      setError("Inserisci il tuo nome.");
      return;
    }
    if (password.length < 8) {
      setError("La password deve avere almeno 8 caratteri.");
      return;
    }
    if (password !== confirm) {
      setError("Le due password non coincidono.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiPost<{ user: User }>("/auth/register", {
        name: name.trim(),
        email: email.trim(),
        password,
      });
      await refresh();
      navigate(result.user.role === "ADMIN" ? "/" : "/me", { replace: true });
    } catch (submitError) {
      setError(registerErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  if (statusQuery.isLoading) {
    return (
      <AuthLayout title="Registrati" subtitle="Verifico se le registrazioni sono aperte…">
        <div className="flex justify-center py-6">
          <Spinner className="h-6 w-6" />
        </div>
      </AuthLayout>
    );
  }

  if (statusQuery.data && !statusQuery.data.open) {
    return (
      <AuthLayout
        eyebrow="Registrazioni chiuse"
        title="Al momento non è possibile registrarsi"
        subtitle="L'amministratore del gruppo famiglia non ha aperto le registrazioni."
        footer={
          <p>
            Hai già un account?{" "}
            <Link to="/login" className="font-semibold hover:underline" style={{ color: "var(--brand-strong)" }}>
              Accedi
            </Link>
          </p>
        }
      >
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Chiedi all&apos;amministratore di creare il tuo account o di attivare le
          registrazioni dalle impostazioni.
        </p>
        <Link to="/login" className="btn btn-primary mt-5 w-full">
          Torna al login
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow="Nuovo membro"
      title="Crea il tuo account"
      subtitle={
        statusQuery.data?.planName
          ? `Registrati per entrare nel gruppo ${statusQuery.data.planName}.`
          : "Registrati per entrare nel gruppo famiglia."
      }
      footer={
        <p>
          Hai già un account?{" "}
          <Link to="/login" className="font-semibold hover:underline" style={{ color: "var(--brand-strong)" }}>
            Accedi
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <ErrorBanner message={error} /> : null}

        <Field label="Nome e cognome" htmlFor="register-name">
          <Input
            id="register-name"
            name="name"
            autoComplete="name"
            placeholder="Mario Rossi"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
          />
        </Field>

        <Field label="Email" htmlFor="register-email">
          <Input
            id="register-email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="nome@esempio.it"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>

        <PasswordInput
          label="Password"
          id="register-password"
          name="password"
          autoComplete="new-password"
          placeholder="Almeno 8 caratteri"
          hint="Almeno 8 caratteri."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <PasswordInput
          label="Conferma password"
          id="register-confirm"
          name="confirm"
          autoComplete="new-password"
          placeholder="Ripeti la password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
        />

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Crea account
        </Button>

        <p
          className="rounded-xl px-3.5 py-3 text-xs leading-relaxed"
          style={{ background: "var(--surface-2)", color: "var(--muted)" }}
        >
          Registrandoti entri nel gruppo famiglia e riceverai le email di promemoria
          per le quote mensili. Puoi chiedere in qualsiasi momento la sospensione
          all&apos;amministratore.
        </p>
      </form>
    </AuthLayout>
  );
}
