import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, Save, Settings2, CreditCard, CalendarDays, Lock, UserPlus, Copy } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { apiPost, apiPut } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorBanner,
  Field,
  Input,
  Skeleton,
  Textarea,
  useToast,
} from "../../components/ui";
import type { Settings } from "../../types";
import { formatDateTime, formatMoney } from "../../lib/format";
import { useSettings } from "./hooks";
import {
  centsToEuroInput,
  errorMessage,
  formatDaysList,
  parseDaysList,
  parseEuroToCents,
} from "./lib";

interface SettingsFormState {
  planName: string;
  monthlyCost: string;
  billingDay: string;
  dueDay: string;
  debtDay: string;
  beforeDays: string;
  afterDays: string;
  iban: string;
  accountHolder: string;
  bankEnabled: boolean;
  cashEnabled: boolean;
  paymentInstructions: string;
  emailFrom: string;
  emailReplyTo: string;
  registrationOpen: boolean;
}

const EMPTY_FORM: SettingsFormState = {
  planName: "",
  monthlyCost: "",
  billingDay: "1",
  dueDay: "10",
  debtDay: "7",
  beforeDays: "",
  afterDays: "",
  iban: "",
  accountHolder: "",
  bankEnabled: true,
  cashEnabled: true,
  paymentInstructions: "",
  emailFrom: "",
  emailReplyTo: "",
  registrationOpen: false,
};

function toForm(settings: Settings): SettingsFormState {
  return {
    planName: settings.planName,
    monthlyCost: centsToEuroInput(settings.monthlyCostCents),
    billingDay: String(settings.billingDay),
    dueDay: String(settings.dueDay),
    debtDay: String(Math.max(settings.dueDay - settings.debtLeadDays, 1)),
    beforeDays: formatDaysList(settings.reminderBeforeDays),
    afterDays: formatDaysList(settings.reminderAfterDays),
    iban: settings.iban ?? "",
    accountHolder: settings.accountHolder ?? "",
    bankEnabled: settings.bankEnabled,
    cashEnabled: settings.cashEnabled,
    paymentInstructions: settings.paymentInstructions ?? "",
    emailFrom: settings.emailFrom,
    emailReplyTo: settings.emailReplyTo ?? "",
    registrationOpen: settings.registrationOpen,
  };
}

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Settings2;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Icon className="h-4 w-4" style={{ color: "var(--brand-strong)" }} />
            {title}
          </span>
        }
        description={description}
      />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function ToggleField({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5"
      style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4"
        style={{ accentColor: "var(--brand)" }}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint ? (
          <span className="block text-xs" style={{ color: "var(--muted)" }}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const settingsQuery = useSettings();
  const [form, setForm] = useState<SettingsFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (settingsQuery.data) {
      setForm(toForm(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  const update = <K extends keyof SettingsFormState>(key: K, value: SettingsFormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const registerUrl = `${window.location.origin}/register`;

  const copyRegisterLink = async () => {
    try {
      await navigator.clipboard.writeText(registerUrl);
      toast.success("Link di registrazione copiato.");
    } catch {
      toast.error("Impossibile copiare il link. Selezionalo manualmente.");
    }
  };

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiPut<{ settings: Settings }>("/settings", payload),
    onSuccess: (result) => {
      setForm(toForm(result.settings));
      queryClient.setQueryData(["settings"], result);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Impostazioni salvate.");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const testMutation = useMutation({
    mutationFn: () => apiPost<{ sent: boolean; error?: string }>("/mail/test", user?.email ? { to: user.email } : {}),
    onSuccess: (result) => {
      if (result.sent) {
        toast.success(`Email di test inviata${user?.email ? ` a ${user.email}` : ""}.`);
      } else {
        toast.error(result.error || "Email di test non inviata.");
      }
      queryClient.invalidateQueries({ queryKey: ["mail-log"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiPost<null>("/auth/change-password", {
        currentPassword: passwordForm.current,
        newPassword: passwordForm.next,
      }),
    onSuccess: () => {
      setPasswordForm({ current: "", next: "", confirm: "" });
      setPasswordError(null);
      toast.success("Password aggiornata.");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (passwordForm.next.length < 8) {
      setPasswordError("La nuova password deve avere almeno 8 caratteri.");
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError("Le due password non coincidono.");
      return;
    }
    passwordMutation.mutate();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!form.planName.trim()) {
      nextErrors.planName = "Inserisci il nome del piano.";
    }

    const monthlyCostCents = parseEuroToCents(form.monthlyCost);
    if (monthlyCostCents === null) {
      nextErrors.monthlyCost = "Inserisci un costo valido.";
    } else if (monthlyCostCents > 1_000_000) {
      nextErrors.monthlyCost = "Il costo massimo è 10.000,00 €.";
    }

    const billingDay = Number(form.billingDay);
    if (!Number.isInteger(billingDay) || billingDay < 1 || billingDay > 28) {
      nextErrors.billingDay = "Indica un giorno tra 1 e 28.";
    }
    const dueDay = Number(form.dueDay);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
      nextErrors.dueDay = "Indica un giorno tra 1 e 28.";
    }
    const debtDay = Number(form.debtDay);
    if (!Number.isInteger(debtDay) || debtDay < 1 || debtDay > 28) {
      nextErrors.debtDay = "Indica un giorno tra 1 e 28.";
    } else if (
      Number.isInteger(dueDay) &&
      dueDay >= 1 &&
      dueDay <= 28 &&
      debtDay > dueDay
    ) {
      nextErrors.debtDay = "Il giorno di fatturazione non può essere dopo la scadenza.";
    }
    // Stored as "days before the due date" so the debt window follows dueDay.
    const debtLeadDays = dueDay - debtDay;

    const beforeDays = parseDaysList(form.beforeDays);
    if (beforeDays === null) {
      nextErrors.beforeDays = "Usa numeri separati da virgola (0–90).";
    }
    const afterDays = parseDaysList(form.afterDays);
    if (afterDays === null) {
      nextErrors.afterDays = "Usa numeri separati da virgola (0–90).";
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.emailFrom.trim())) {
      nextErrors.emailFrom = "Inserisci un'email valida.";
    }
    if (form.emailReplyTo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.emailReplyTo.trim())) {
      nextErrors.emailReplyTo = "Inserisci un'email valida o lascia vuoto.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error("Controlla i campi evidenziati.");
      return;
    }

    saveMutation.mutate({
      planName: form.planName.trim(),
      monthlyCostCents,
      billingDay,
      dueDay,
      debtLeadDays,
      reminderBeforeDays: beforeDays,
      reminderAfterDays: afterDays,
      iban: form.iban.trim() || null,
      accountHolder: form.accountHolder.trim() || null,
      bankEnabled: form.bankEnabled,
      cashEnabled: form.cashEnabled,
      paymentInstructions: form.paymentInstructions.trim() || null,
      emailFrom: form.emailFrom.trim(),
      emailReplyTo: form.emailReplyTo.trim() || null,
      registrationOpen: form.registrationOpen,
    });
  };

  if (settingsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-48" />
        ))}
      </div>
    );
  }

  if (settingsQuery.isError) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Impostazioni</h1>
        <ErrorBanner message={errorMessage(settingsQuery.error)} />
        <Button variant="secondary" onClick={() => settingsQuery.refetch()}>
          Riprova
        </Button>
      </div>
    );
  }

  const settings = settingsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Impostazioni</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--muted)" }}>
            Costo del piano, giorni di scadenza, dati di pagamento e mittente email.
          </p>
        </div>
        <Button type="submit" form="settings-form" loading={saveMutation.isPending}>
          <Save className="h-4 w-4" />
          Salva impostazioni
        </Button>
      </div>

      <form id="settings-form" className="space-y-5" onSubmit={submit}>
        <SectionCard
          icon={Settings2}
          title="Piano"
          description="Costo mensile diviso tra i membri attivi."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome piano" htmlFor="settings-plan" error={errors.planName}>
              <Input
                id="settings-plan"
                value={form.planName}
                onChange={(event) => update("planName", event.target.value)}
                placeholder="Spotify Family"
              />
            </Field>
            <Field
              label="Costo mensile (€)"
              htmlFor="settings-cost"
              error={errors.monthlyCost}
              hint="Usa la virgola per i decimali, es. 19,99."
            >
              <Input
                id="settings-cost"
                inputMode="decimal"
                value={form.monthlyCost}
                onChange={(event) => update("monthlyCost", event.target.value)}
                placeholder="19,99"
              />
            </Field>
          </div>
          {settings ? (
            <p className="mt-3 text-xs" style={{ color: "var(--muted)" }}>
              Valuta: {settings.currency} · Quota attuale:{" "}
              {formatMoney(settings.monthlyCostCents)} al mese
            </p>
          ) : null}
        </SectionCard>

        <SectionCard
          icon={CalendarDays}
          title="Scadenze e solleciti"
          description="Giorni del mese usati per generare periodi e scadenze."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Giorno di creazione del mese"
              htmlFor="settings-billing-day"
              error={errors.billingDay}
              hint="Giorno in cui compare il periodo del mese (1 = primo del mese). Non determina l'inizio del debito."
            >
              <Input
                id="settings-billing-day"
                type="number"
                min={1}
                max={28}
                value={form.billingDay}
                onChange={(event) => update("billingDay", event.target.value)}
              />
            </Field>
            <Field
              label="Giorno di scadenza"
              htmlFor="settings-due-day"
              error={errors.dueDay}
              hint="Giorno del mese in cui scadono le quote (1–28)."
            >
              <Input
                id="settings-due-day"
                type="number"
                min={1}
                max={28}
                value={form.dueDay}
                onChange={(event) => update("dueDay", event.target.value)}
              />
            </Field>
            <Field
              label="Giorno di fatturazione"
              htmlFor="settings-debt-day"
              error={errors.debtDay}
              hint="Da questo giorno le quote del mese iniziano a contare come debito (deve essere entro la scadenza)."
            >
              <Input
                id="settings-debt-day"
                type="number"
                min={1}
                max={28}
                value={form.debtDay}
                onChange={(event) => update("debtDay", event.target.value)}
              />
            </Field>
            <Field
              label="Solleciti prima della scadenza"
              htmlFor="settings-before-days"
              error={errors.beforeDays}
              hint="Giorni prima, separati da virgola. Es. 3, 1."
            >
              <Input
                id="settings-before-days"
                value={form.beforeDays}
                onChange={(event) => update("beforeDays", event.target.value)}
                placeholder="3, 1"
              />
            </Field>
            <Field
              label="Solleciti dopo la scadenza"
              htmlFor="settings-after-days"
              error={errors.afterDays}
              hint="Giorni dopo, separati da virgola. Es. 3, 7, 14."
            >
              <Input
                id="settings-after-days"
                value={form.afterDays}
                onChange={(event) => update("afterDays", event.target.value)}
                placeholder="3, 7, 14"
              />
            </Field>
          </div>
        </SectionCard>

        <SectionCard
          icon={CreditCard}
          title="Pagamenti"
          description="Dati mostrati ai membri per effettuare il pagamento."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Intestatario" htmlFor="settings-holder">
              <Input
                id="settings-holder"
                value={form.accountHolder}
                onChange={(event) => update("accountHolder", event.target.value)}
                placeholder="Mario Rossi"
              />
            </Field>
            <Field label="IBAN" htmlFor="settings-iban">
              <Input
                id="settings-iban"
                value={form.iban}
                onChange={(event) => update("iban", event.target.value)}
                placeholder="IT00 X000 0000 0000 0000 0000 000"
              />
            </Field>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <ToggleField
              id="settings-bank"
              label="Bonifico abilitato"
              hint="Mostra IBAN e istruzioni per il bonifico."
              checked={form.bankEnabled}
              onChange={(checked) => update("bankEnabled", checked)}
            />
            <ToggleField
              id="settings-cash"
              label="Contanti abilitato"
              hint="Consente ai membri di segnalare pagamenti in contanti."
              checked={form.cashEnabled}
              onChange={(checked) => update("cashEnabled", checked)}
            />
          </div>
          <Field
            label="Istruzioni di pagamento"
            htmlFor="settings-instructions"
            className="mt-4"
            hint="Testo libero mostrato nell'area membro."
          >
            <Textarea
              id="settings-instructions"
              rows={3}
              value={form.paymentInstructions}
              onChange={(event) => update("paymentInstructions", event.target.value)}
              placeholder="Es. Inserisci il tuo nome nella causale del bonifico."
            />
          </Field>
        </SectionCard>

        <SectionCard
          icon={UserPlus}
          title="Registrazioni"
          description="Apri o chiudi la registrazione autonoma dei membri dal link pubblico."
        >
          <ToggleField
            id="settings-registration"
            label="Registrazioni aperte"
            hint="Chiunque abbia il link può creare un account membro. Il nuovo membro viene aggiunto subito al periodo corrente aperto."
            checked={form.registrationOpen}
            onChange={(checked) => update("registrationOpen", checked)}
          />
          <div
            className="mt-4 rounded-xl border p-3"
            style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}
          >
            <p className="label">Link pubblico</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                readOnly
                value={registerUrl}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="Link di registrazione"
              />
              <Button type="button" variant="secondary" size="sm" onClick={copyRegisterLink}>
                <Copy className="h-4 w-4" />
                Copia
              </Button>
              <a
                href={registerUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost btn-sm"
              >
                Apri
              </a>
            </div>
            <p className="help">
              Se disattivate, la pagina mostra un messaggio e non crea account. Puoi sospendere
              un membro in qualsiasi momento da Membri.
            </p>
          </div>
        </SectionCard>

        <SectionCard
          icon={Mail}
          title="Email"
          description="Mittente e indirizzo di risposta per le comunicazioni."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mittente (From)" htmlFor="settings-email-from" error={errors.emailFrom}>
              <Input
                id="settings-email-from"
                type="email"
                value={form.emailFrom}
                onChange={(event) => update("emailFrom", event.target.value)}
                placeholder="noreply@example.com"
              />
            </Field>
            <Field
              label="Risposta a (Reply-To)"
              htmlFor="settings-email-reply"
              error={errors.emailReplyTo}
              hint="Opzionale."
            >
              <Input
                id="settings-email-reply"
                type="email"
                value={form.emailReplyTo}
                onChange={(event) => update("emailReplyTo", event.target.value)}
                placeholder="admin@example.com"
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              L'email di test viene inviata a {user?.email ?? "il tuo indirizzo amministratore"}.
            </p>
            <Button
              variant="secondary"
              onClick={() => testMutation.mutate()}
              loading={testMutation.isPending}
            >
              <Mail className="h-4 w-4" />
              Invia email di test
            </Button>
          </div>
        </SectionCard>

        <div className="flex justify-end">
          <Button type="submit" loading={saveMutation.isPending}>
            <Save className="h-4 w-4" />
            Salva impostazioni
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Lock className="h-4 w-4" style={{ color: "var(--brand-strong)" }} />
              Sicurezza
            </span>
          }
          description="Cambia la password del tuo account amministratore."
        />
        <CardBody>
          <form onSubmit={submitPassword} className="grid gap-4 sm:grid-cols-3">
            <Field label="Password attuale" htmlFor="pwd-current">
              <Input
                id="pwd-current"
                type="password"
                autoComplete="current-password"
                value={passwordForm.current}
                onChange={(event) =>
                  setPasswordForm((previous) => ({ ...previous, current: event.target.value }))
                }
                required
              />
            </Field>
            <Field label="Nuova password" htmlFor="pwd-next" hint="Almeno 8 caratteri.">
              <Input
                id="pwd-next"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={passwordForm.next}
                onChange={(event) =>
                  setPasswordForm((previous) => ({ ...previous, next: event.target.value }))
                }
                required
              />
            </Field>
            <Field label="Conferma nuova password" htmlFor="pwd-confirm">
              <Input
                id="pwd-confirm"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={passwordForm.confirm}
                onChange={(event) =>
                  setPasswordForm((previous) => ({ ...previous, confirm: event.target.value }))
                }
                required
              />
            </Field>
            {passwordError ? (
              <p className="error-text sm:col-span-3">{passwordError}</p>
            ) : null}
            <div className="flex justify-end sm:col-span-3">
              <Button
                type="submit"
                variant="secondary"
                loading={passwordMutation.isPending}
              >
                <Lock className="h-4 w-4" />
                Aggiorna password
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Informazioni applicazione"
          description="Dati di sola lettura usati dal backend."
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              URL applicazione
            </p>
            <p className="mt-1 break-all text-sm font-semibold">{window.location.origin}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Fuso orario
            </p>
            <p className="mt-1 text-sm font-semibold">{settings?.timezone ?? "—"}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Locale
            </p>
            <p className="mt-1 text-sm font-semibold">{settings?.locale ?? "—"}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Ultimo aggiornamento
            </p>
            <p className="mt-1 text-sm font-semibold">
              {formatDateTime(settings?.updatedAt)}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Lo scheduler usa questi valori per creare i periodi e inviare i solleciti ogni
              giorno alle 08:00 nel fuso orario configurato.
            </p>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
