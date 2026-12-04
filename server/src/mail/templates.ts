import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "../lib/constants";
import { formatDateShort, formatDateTimeIt } from "../lib/dates";
import { formatCents } from "../lib/money";
import type {
  PaymentInfo,
  ReminderKind,
  ReminderSettingsInfo,
  ReportInfo,
} from "./service";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const BRAND = "#1db954";
const TEXT = "#1f2937";
const MUTED = "#6b7280";
const BORDER = "#e5e7eb";
const PAGE = "#f3f4f6";

const FONT_STACK =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** Minimal HTML escaping for every user-controlled string embedded in emails. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape and preserve line breaks. */
function multiline(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, "<br />");
}

function layout(args: {
  brand: string;
  title: string;
  preheader: string;
  body: string;
}): string {
  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <title>${escapeHtml(args.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${PAGE};font-family:${FONT_STACK};color:${TEXT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(args.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${PAGE};padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:${BRAND};padding:20px 28px;">
              <span style="font-size:18px;line-height:24px;font-weight:700;color:#ffffff;letter-spacing:0.2px;">${escapeHtml(args.brand)}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 8px;">${args.body}</td>
          </tr>
          <tr>
            <td style="padding:18px 28px;border-top:1px solid ${BORDER};font-size:12px;line-height:18px;color:${MUTED};">
              Email automatica del pannello Spotify Family. Non rispondere a questo messaggio.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function heading(text: string): string {
  return `<h1 style="margin:0 0 16px;font-size:22px;line-height:28px;font-weight:700;color:${TEXT};">${escapeHtml(text)}</h1>`;
}

function subheading(text: string): string {
  return `<h2 style="margin:24px 0 10px;font-size:16px;line-height:22px;font-weight:700;color:${TEXT};">${escapeHtml(text)}</h2>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:23px;color:${TEXT};">${escapeHtml(text)}</p>`;
}

function paragraphHtml(html: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:23px;color:${TEXT};">${html}</p>`;
}

function callout(html: string): string {
  return `<div style="margin:0 0 20px;padding:14px 16px;background-color:#f0fdf4;border-left:4px solid ${BRAND};border-radius:6px;font-size:14px;line-height:22px;color:${TEXT};">${html}</div>`;
}

function detailsTable(rows: Array<{ label: string; value: string }>): string {
  const cells = rows
    .map(
      (row) => `
              <tr>
                <td style="padding:8px 0;font-size:14px;line-height:20px;color:${MUTED};vertical-align:top;">${escapeHtml(
                  row.label,
                )}</td>
                <td style="padding:8px 0;font-size:14px;line-height:20px;color:${TEXT};font-weight:600;text-align:right;vertical-align:top;">${escapeHtml(
                  row.value,
                )}</td>
              </tr>`,
    )
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border-top:1px solid ${BORDER};border-bottom:1px solid ${BORDER};">${cells}</table>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0 12px;"><a href="${escapeHtml(
    href,
  )}" style="display:inline-block;background-color:${BRAND};color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:700;padding:12px 22px;border-radius:999px;">${escapeHtml(
    label,
  )}</a></p>`;
}

function linkFallback(href: string): string {
  return `<p style="margin:0 0 16px;font-size:12px;line-height:18px;color:${MUTED};word-break:break-all;">Se il pulsante non funziona, copia questo link nel browser:<br /><a href="${escapeHtml(
    href,
  )}" style="color:#0f9d46;">${escapeHtml(href)}</a></p>`;
}

function portalUrl(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/me`;
}

function methodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method;
}

function reminderSubject(kind: ReminderKind, label: string): string {
  switch (kind) {
    case "before":
      return `Promemoria: quota Spotify di ${label}`;
    case "due":
      return `Oggi scade la quota Spotify di ${label}`;
    case "after":
      return `Quota Spotify di ${label} in ritardo`;
    case "manual":
    default:
      return `Promemoria di pagamento — ${label}`;
  }
}

function reminderIntro(kind: ReminderKind, label: string, due: string): string {
  switch (kind) {
    case "before":
      return `La quota Spotify di ${label} scade il ${due}.`;
    case "due":
      return `Oggi, ${due}, scade la quota Spotify di ${label}.`;
    case "after":
      return `La quota Spotify di ${label}, con scadenza ${due}, risulta ancora da pagare.`;
    case "manual":
    default:
      return `Ecco un promemoria per la quota Spotify di ${label}, con scadenza ${due}.`;
  }
}

export function inviteEmail(args: {
  name: string;
  link: string;
  planName: string;
}): EmailContent {
  const subject = `Invito — ${args.planName}`;
  const body = [
    heading("Benvenuto nel gruppo"),
    paragraph(`Ciao ${args.name},`),
    paragraph(
      `Sei stato invitato a entrare nel pannello di ${args.planName} per gestire la tua quota mensile Spotify.`,
    ),
    paragraph(
      "Clicca il pulsante per scegliere la password e attivare il tuo account. Il link è valido per 7 giorni.",
    ),
    button(args.link, "Accetta l'invito"),
    linkFallback(args.link),
    paragraph("Se non riconosci questo invito, puoi ignorare questa email."),
  ].join("");

  const text = [
    `Ciao ${args.name},`,
    "",
    `Sei stato invitato a entrare nel pannello di ${args.planName} per gestire la tua quota mensile Spotify.`,
    "Clicca il link per scegliere la password e attivare il tuo account. Il link è valido per 7 giorni:",
    args.link,
    "",
    "Se non riconosci questo invito, puoi ignorare questa email.",
  ].join("\n");

  return {
    subject,
    html: layout({
      brand: args.planName,
      title: subject,
      preheader: `Invito a ${args.planName}, valido per 7 giorni.`,
      body,
    }),
    text,
  };
}

export function passwordResetEmail(args: {
  name: string;
  link: string;
  planName: string;
}): EmailContent {
  const subject = `Reimposta la password — ${args.planName}`;
  const body = [
    heading("Reimposta la password"),
    paragraph(`Ciao ${args.name},`),
    paragraph(
      "Abbiamo ricevuto una richiesta di reimpostazione della password per il tuo account.",
    ),
    paragraph(
      "Clicca il pulsante per scegliere una nuova password. Il link è valido per 2 ore.",
    ),
    button(args.link, "Reimposta la password"),
    linkFallback(args.link),
    paragraph(
      "Se non hai richiesto il cambio password, ignora questa email: la tua password attuale resta valida.",
    ),
  ].join("");

  const text = [
    `Ciao ${args.name},`,
    "",
    "Abbiamo ricevuto una richiesta di reimpostazione della password per il tuo account.",
    "Clicca il link per scegliere una nuova password. Il link è valido per 2 ore:",
    args.link,
    "",
    "Se non hai richiesto il cambio password, ignora questa email: la tua password attuale resta valida.",
  ].join("\n");

  return {
    subject,
    html: layout({
      brand: args.planName,
      title: subject,
      preheader: "Link valido per 2 ore.",
      body,
    }),
    text,
  };
}

export function reminderEmail(args: {
  user: { name: string };
  charge: {
    amountCents: number;
    paidCents: number;
    dueDate: Date;
    period: { label: string };
  };
  settings: ReminderSettingsInfo;
  kind: ReminderKind;
  balanceCents: number;
  appUrl: string;
}): EmailContent {
  const { user, charge, settings, kind, balanceCents, appUrl } = args;
  const label = charge.period.label;
  const due = formatDateShort(charge.dueDate, settings.timezone);
  const residual = Math.max(charge.amountCents - charge.paidCents, 0);
  const subject = reminderSubject(kind, label);
  const portal = portalUrl(appUrl);

  const rows: Array<{ label: string; value: string }> = [
    { label: "Periodo", value: label },
  ];
  if (charge.paidCents > 0) {
    rows.push({ label: "Importo quota", value: formatCents(charge.amountCents) });
    rows.push({ label: "Già pagato", value: formatCents(charge.paidCents) });
  }
  rows.push({ label: "Importo da pagare", value: formatCents(residual) });
  rows.push({ label: "Scadenza", value: due });
  if (balanceCents !== residual) {
    rows.push({ label: "Saldo totale", value: formatCents(balanceCents) });
  }

  const blocks: string[] = [];
  const textBlocks: string[] = [];

  if (
    settings.bankEnabled &&
    (settings.iban || settings.accountHolder)
  ) {
    const bankRows: Array<{ label: string; value: string }> = [];
    if (settings.iban) {
      bankRows.push({ label: "IBAN", value: settings.iban });
    }
    if (settings.accountHolder) {
      bankRows.push({ label: "Intestatario", value: settings.accountHolder });
    }
    blocks.push(subheading("Pagamento con bonifico"), detailsTable(bankRows));
    textBlocks.push("Pagamento con bonifico:");
    if (settings.iban) {
      textBlocks.push(`IBAN: ${settings.iban}`);
    }
    if (settings.accountHolder) {
      textBlocks.push(`Intestatario: ${settings.accountHolder}`);
    }
  } else if (settings.bankEnabled) {
    blocks.push(
      subheading("Pagamento con bonifico"),
      paragraph("Contatta il referente del gruppo per ricevere i dati bancari."),
    );
    textBlocks.push(
      "Pagamento con bonifico: contatta il referente del gruppo per ricevere i dati bancari.",
    );
  }

  if (settings.cashEnabled) {
    blocks.push(
      subheading("Pagamento in contanti"),
      paragraph(
        "Puoi consegnare l'importo in contanti al referente del gruppo.",
      ),
    );
    textBlocks.push(
      "Pagamento in contanti: puoi consegnare l'importo al referente del gruppo.",
    );
  }

  if (settings.paymentInstructions) {
    blocks.push(
      subheading("Istruzioni"),
      paragraphHtml(multiline(settings.paymentInstructions)),
    );
    textBlocks.push("Istruzioni:", settings.paymentInstructions);
  }

  const balanceNote =
    balanceCents !== residual
      ? `Il saldo totale di ${formatCents(
          balanceCents,
        )} include eventuali altre quote non saldate.`
      : "";

  const body = [
    heading("Promemoria di pagamento"),
    paragraph(`Ciao ${user.name},`),
    paragraph(reminderIntro(kind, label, due)),
    detailsTable(rows),
    ...(balanceNote ? [paragraph(balanceNote)] : []),
    ...blocks,
    button(portal, "Vai al portale"),
    paragraph(
      "Dal portale puoi vedere tutte le quote, segnalare un pagamento e consultare lo storico.",
    ),
  ].join("");

  const text = [
    `Ciao ${user.name},`,
    "",
    reminderIntro(kind, label, due),
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
    ...(balanceNote ? ["", balanceNote] : []),
    "",
    ...textBlocks,
    "",
    `Vai al portale: ${portal}`,
    "",
    "Dal portale puoi vedere tutte le quote, segnalare un pagamento e consultare lo storico.",
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");

  return {
    subject,
    html: layout({
      brand: settings.planName,
      title: subject,
      preheader: `${formatCents(residual)} — scadenza ${due}.`,
      body,
    }),
    text,
  };
}

export function paymentConfirmedEmail(args: {
  user: { name: string };
  payment: PaymentInfo;
  settings: ReminderSettingsInfo;
  appUrl: string;
  periodLabel?: string | null;
}): EmailContent {
  const { user, payment, settings, appUrl, periodLabel } = args;
  const amount = formatCents(payment.amountCents);
  const date = formatDateShort(payment.paidAt, settings.timezone);
  const method = methodLabel(payment.method);
  const subject = `Pagamento confermato — ${amount}`;
  const portal = portalUrl(appUrl);

  const rows: Array<{ label: string; value: string }> = [
    { label: "Importo", value: amount },
    { label: "Data", value: date },
    { label: "Metodo", value: method },
  ];
  if (periodLabel) {
    rows.push({ label: "Periodo", value: periodLabel });
  }
  if (payment.reference) {
    rows.push({ label: "Riferimento", value: payment.reference });
  }

  const body = [
    heading("Grazie!"),
    paragraph(`Ciao ${user.name},`),
    paragraph("Abbiamo registrato il tuo pagamento. Grazie per il contributo!"),
    detailsTable(rows),
    button(portal, "Apri il portale"),
    paragraph(
      "Dal portale puoi consultare il riepilogo aggiornato delle quote e dei pagamenti.",
    ),
  ].join("");

  const text = [
    `Ciao ${user.name},`,
    "",
    "Abbiamo registrato il tuo pagamento. Grazie per il contributo!",
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
    "",
    `Apri il portale: ${portal}`,
  ].join("\n");

  return {
    subject,
    html: layout({
      brand: settings.planName,
      title: subject,
      preheader: `Pagamento di ${amount} registrato.`,
      body,
    }),
    text,
  };
}

export function paymentRejectedEmail(args: {
  user: { name: string };
  report: ReportInfo;
  settings: ReminderSettingsInfo;
  appUrl: string;
}): EmailContent {
  const { user, report, settings, appUrl } = args;
  const amount = formatCents(report.amountCents);
  const date = formatDateShort(report.paidAt, settings.timezone);
  const method = methodLabel(report.method);
  const subject = `Pagamento non confermato — ${amount}`;
  const portal = portalUrl(appUrl);

  const rows: Array<{ label: string; value: string }> = [
    { label: "Importo", value: amount },
    { label: "Data", value: date },
    { label: "Metodo", value: method },
  ];

  const noteBlock = report.adminNote
    ? callout(
        `<strong style="display:block;margin-bottom:4px;">Nota dell'amministratore</strong>${multiline(
          report.adminNote,
        )}`,
      )
    : "";

  const body = [
    heading("Pagamento non confermato"),
    paragraph(`Ciao ${user.name},`),
    paragraph(
      "Il pagamento che hai segnalato non è stato confermato. Controlla i dettagli qui sotto.",
    ),
    detailsTable(rows),
    noteBlock,
    paragraph(
      "Puoi verificare i dati e segnalare di nuovo il pagamento dal portale, oppure contattare l'amministratore.",
    ),
    button(portal, "Apri il portale"),
  ].join("");

  const text = [
    `Ciao ${user.name},`,
    "",
    "Il pagamento che hai segnalato non è stato confermato. Controlla i dettagli:",
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
    ...(report.adminNote
      ? ["", "Nota dell'amministratore:", report.adminNote]
      : []),
    "",
    "Puoi verificare i dati e segnalare di nuovo il pagamento dal portale, oppure contattare l'amministratore.",
    `Apri il portale: ${portal}`,
  ].join("\n");

  return {
    subject,
    html: layout({
      brand: settings.planName,
      title: subject,
      preheader: `Il pagamento di ${amount} non è stato confermato.`,
      body,
    }),
    text,
  };
}

export function testEmail(args: {
  planName: string;
  to: string;
  sentAt: Date;
  timezone: string;
}): EmailContent {
  const subject = "Email di test — Spotify Family Dashboard";
  const when = formatDateTimeIt(args.sentAt, args.timezone);

  const rows: Array<{ label: string; value: string }> = [
    { label: "Destinatario", value: args.to },
    { label: "Inviata il", value: when },
    { label: "Piano", value: args.planName },
  ];

  const body = [
    heading("Configurazione email funzionante"),
    paragraph(
      `Questa è un'email di test inviata dal pannello di ${args.planName}.`,
    ),
    paragraph(
      "Se stai leggendo questo messaggio, il server SMTP è configurato correttamente e le email possono essere consegnate.",
    ),
    detailsTable(rows),
  ].join("");

  const text = [
    "Configurazione email funzionante",
    "",
    `Questa è un'email di test inviata dal pannello di ${args.planName}.`,
    "Se stai leggendo questo messaggio, il server SMTP è configurato correttamente.",
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
  ].join("\n");

  return {
    subject,
    html: layout({
      brand: args.planName,
      title: subject,
      preheader: "Verifica della configurazione SMTP.",
      body,
    }),
    text,
  };
}
