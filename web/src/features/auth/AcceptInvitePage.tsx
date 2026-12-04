import { AlertCircle, ArrowLeft, CheckCircle2, Circle, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiGet, apiPost, ApiError, buildQuery } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  Avatar,
  Button,
  ErrorBanner,
  Spinner,
  useToast,
} from "../../components/ui";
import type { User } from "../../types";
import { AuthLayout } from "./components/AuthLayout";
import { PasswordInput } from "./components/PasswordInput";

interface FormErrors {
  password?: string;
  confirm?: string;
}

function PasswordHint({ password }: { password: string }) {
  const checks = [
    { ok: password.length >= 8, label: "Almeno 8 caratteri" },
    { ok: /[0-9]/.test(password), label: "Almeno un numero (consigliato)" },
    { ok: /[^A-Za-z0-9]/.test(password), label: "Almeno un simbolo (consigliato)" },
  ];

  return (
    <span className="block space-y-1">
      {checks.map((check) => (
        <span
          key={check.label}
          className="flex items-center gap-1.5"
          style={{ color: check.ok ? "var(--success)" : "var(--muted)" }}
        >
          {check.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {check.label}
        </span>
      ))}
    </span>
  );
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const toast = useToast();

  const inviteQuery = useQuery({
    queryKey: ["auth-invite", token],
    queryFn: () => apiGet<{ email: string; name: string }>(`/auth/invite${buildQuery({ token })}`),
    enabled: token.length > 0,
    retry: false,
    staleTime: 60_000,
  });

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const invalidCard = (message: string) => (
    <AuthLayout
      eyebrow="Attivazione account"
      title="Link non valido"
      subtitle="Non riusciamo ad attivare l'account con questo link."
      footer={
        <p>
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
      <div className="space-y-4">
        <ErrorBanner message={message} />
        <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
          Il link potrebbe essere scaduto o già essere stato usato. Chiedi
          all&apos;amministratore di inviarti un nuovo invito.
        </p>
        <Link to="/login" className="btn btn-primary w-full">
          <ArrowLeft className="h-4 w-4" />
          Torna al login
        </Link>
      </div>
    </AuthLayout>
  );

  if (!token) {
    return invalidCard(
      "Manca il token di invito. Apri il link completo ricevuto via email.",
    );
  }

  if (inviteQuery.isLoading) {
    return (
      <AuthLayout
        eyebrow="Attivazione account"
        title="Verifica del link"
        subtitle="Stiamo controllando il tuo invito, un momento…"
      >
        <div className="flex items-center justify-center gap-3 py-6">
          <Spinner className="h-5 w-5" />
          <span className="text-sm" style={{ color: "var(--muted)" }}>
            Verifica in corso…
          </span>
        </div>
      </AuthLayout>
    );
  }

  if (inviteQuery.isError || !inviteQuery.data) {
    return invalidCard(
      "Il link di invito non è valido o è scaduto. Non è possibile attivare l'account.",
    );
  }

  const invite = inviteQuery.data;

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (password.length < 8) {
      next.password = "La password deve contenere almeno 8 caratteri.";
    }
    if (confirm !== password) {
      next.confirm = "Le password non coincidono.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setFormError(null);
    setTokenInvalid(false);
    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiPost<{ user: User }>("/auth/accept-invite", {
        token,
        password,
      });

      try {
        await refresh();
      } catch {
        // The session cookie is already set; the next page load will retry.
      }

      toast.success("Account attivato");
      navigate(result.user.role === "ADMIN" ? "/" : "/me", { replace: true });
    } catch (error) {
      if (error instanceof ApiError && [400, 404, 410, 422].includes(error.status)) {
        setTokenInvalid(true);
        setFormError(
          "Il link di invito non è valido o è scaduto. Chiedi un nuovo invito all'amministratore.",
        );
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError("Troppe richieste. Attendi qualche minuto e riprova.");
      } else {
        setFormError("Attivazione non riuscita. Riprova tra qualche istante.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Attivazione account"
      title="Attiva il tuo account"
      subtitle="Imposta una password per accedere all'area membro e vedere quote e pagamenti."
      footer={
        <p>
          Hai già attivato l&apos;account?{" "}
          <Link
            to="/login"
            className="font-semibold hover:underline"
            style={{ color: "var(--brand-strong)" }}
          >
            Accedi
          </Link>
        </p>
      }
    >
      <div className="space-y-5">
        <div
          className="flex items-center gap-3 rounded-xl border px-3.5 py-3"
          style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
        >
          <Avatar name={invite.name || invite.email} />
          <div className="min-w-0">
            <p
              className="text-[11px] font-bold uppercase tracking-[0.1em]"
              style={{ color: "var(--muted)" }}
            >
              Account da attivare
            </p>
            <p className="truncate text-sm font-bold">{invite.name}</p>
            <p className="truncate text-xs" style={{ color: "var(--muted)" }}>
              {invite.email}
            </p>
          </div>
          <UserRound className="ml-auto h-4 w-4 shrink-0" style={{ color: "var(--muted)" }} />
        </div>

        {formError ? (
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--danger)" }} />
              <ErrorBanner message={formError} />
            </div>
            {tokenInvalid ? (
              <Link to="/login" className="btn btn-secondary w-full">
                <ArrowLeft className="h-4 w-4" />
                Torna al login
              </Link>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <PasswordInput
            label="Password"
            id="invite-password"
            name="password"
            autoComplete="new-password"
            placeholder="Scegli una password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
            hint={<PasswordHint password={password} />}
            required
            autoFocus
          />

          <PasswordInput
            label="Conferma password"
            id="invite-password-confirm"
            name="confirm"
            autoComplete="new-password"
            placeholder="Ripeti la password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            error={errors.confirm}
            required
          />

          <Button type="submit" className="w-full" size="lg" loading={submitting}>
            Attiva account
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
