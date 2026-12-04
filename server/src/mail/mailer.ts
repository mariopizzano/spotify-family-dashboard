import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env";

export interface RawMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  from?: string;
  replyTo?: string | null;
}

export interface RawMailResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

let transporter: Transporter | null = null;

/** SMTP needs a host and credentials; partial configuration is treated as missing. */
export function isMailConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function getTransporter(): Transporter | null {
  if (!isMailConfigured()) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER!,
        pass: env.SMTP_PASS!,
      },
      pool: false,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
      // TLS options are left to Nodemailer's secure defaults.
    });
  }

  return transporter;
}

/** Best-effort send. Never throws; transport or configuration errors are returned. */
export async function sendRawMail(input: RawMailInput): Promise<RawMailResult> {
  const transport = getTransporter();
  if (!transport) {
    return {
      ok: false,
      error: "SMTP non configurato: imposta SMTP_HOST, SMTP_USER e SMTP_PASS.",
    };
  }

  try {
    const info = await transport.sendMail({
      from: input.from || env.MAIL_FROM,
      to: input.to,
      replyTo: input.replyTo || env.MAIL_REPLY_TO || undefined,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });

    return { ok: true, messageId: info.messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[mail] SMTP send failed:", message);
    return { ok: false, error: message };
  }
}
