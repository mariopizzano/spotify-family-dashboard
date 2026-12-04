import { ArrowLeft, KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiPost, ApiError } from "../../api/client";
import { Button, ErrorBanner, useToast } from "../../components/ui";
import { AuthLayout } from "./components/AuthLayout";
import { PasswordInput } from "./components/PasswordInput";

interface FormErrors {
  password?: string;
  confirm?: string;
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const navigate = useNavigate();
  const toast = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!token) {
    return (
      <AuthLayout
        eyebrow="Reimposta password"
        title="Link non valido"
        subtitle="Il link di reimpostazione è incompleto o non è stato copiato correttamente."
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
          <ErrorBanner message="Manca il token di reimpostazione. Richiedi un nuovo link per continuare." />
          <Link to="/forgot-password" className="btn btn-primary w-full">
            <KeyRound className="h-4 w-4" />
            Richiedi un nuovo link
          </Link>
          <Link to="/login" className="btn btn-ghost w-full">
            <ArrowLeft className="h-4 w-4" />
            Torna al login
          </Link>
        </div>
      </AuthLayout>
    );
  }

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
      await apiPost<void>("/auth/reset-password", { token, password });
      toast.success("Password reimpostata. Ora puoi accedere.");
      navigate("/login", { replace: true });
    } catch (error) {
      if (
        error instanceof ApiError &&
        [400, 404, 410, 422].includes(error.status)
      ) {
        setTokenInvalid(true);
        setFormError(
          "Il link di reimpostazione non è valido o è scaduto. Richiedine uno nuovo.",
        );
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError("Troppe richieste. Attendi qualche minuto e riprova.");
      } else {
        setFormError("Reimpostazione non riuscita. Riprova tra qualche istante.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Reimposta password"
      title="Scegli una nuova password"
      subtitle="La nuova password sostituirà quella attuale e potrà essere usata subito per accedere."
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
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <div className="space-y-2">
            <ErrorBanner message={formError} />
            {tokenInvalid ? (
              <Link to="/forgot-password" className="btn btn-secondary w-full">
                <KeyRound className="h-4 w-4" />
                Richiedi un nuovo link
              </Link>
            ) : null}
          </div>
        ) : null}

        <PasswordInput
          label="Nuova password"
          id="reset-password"
          name="password"
          autoComplete="new-password"
          placeholder="Almeno 8 caratteri"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          hint="Usa almeno 8 caratteri. Meglio se includi lettere, numeri e simboli."
          required
          autoFocus
        />

        <PasswordInput
          label="Conferma password"
          id="reset-password-confirm"
          name="confirm"
          autoComplete="new-password"
          placeholder="Ripeti la nuova password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          error={errors.confirm}
          required
        />

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Reimposta password
        </Button>
      </form>
    </AuthLayout>
  );
}
