/**
 * Renders the reminder email templates with synthetic data so they can be
 * reviewed in a browser. Output: docs/email-examples/*.html
 *
 *   npm --workspace server exec tsx prisma/email-examples.ts
 */
import fs from "node:fs";
import path from "node:path";
import { reminderEmail } from "../src/mail/templates";
import type { ReminderKind } from "../src/mail/service";

const outputDir = path.resolve(__dirname, "../../docs/email-examples");
fs.mkdirSync(outputDir, { recursive: true });

const settings = {
  planName: "Spotify Premium Family",
  currency: "EUR",
  iban: "IT00X0000000000000000000000",
  accountHolder: "Mario Rossi",
  bankEnabled: true,
  cashEnabled: true,
  paymentInstructions: 'Inserisci "Quota Spotify" e il tuo nome nella causale del bonifico.',
  timezone: "Europe/Rome",
};

const kinds: ReminderKind[] = ["before", "due", "after", "manual"];
const links: Array<{ kind: ReminderKind; subject: string; file: string }> = [];

for (const kind of kinds) {
  const content = reminderEmail({
    user: { name: "Anna Rossi" },
    charge: {
      amountCents: 420,
      paidCents: 0,
      dueDate: new Date("2026-12-18T12:00:00+01:00"),
      period: { label: "Dicembre 2026" },
    },
    settings,
    kind,
    balanceCents: kind === "after" ? 840 : 420,
    appUrl: "https://spotify.example.com",
  });

  const file = `reminder-${kind}.html`;
  fs.writeFileSync(path.join(outputDir, file), content.html, "utf8");
  links.push({ kind, subject: content.subject, file });
}

const index = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Esempi email di sollecito</title>
<style>
  body { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background:#0b1210; color:#eaf3ee; margin:0; padding:40px 20px; }
  main { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  p { color:#9fb3a8; margin: 0 0 24px; }
  ul { list-style:none; padding:0; display:grid; gap:10px; }
  a { display:flex; justify-content:space-between; gap:16px; padding:14px 16px; border:1px solid #26352e; border-radius:12px; background:#131c18; color:#eaf3ee; text-decoration:none; }
  a:hover { border-color:#1db954; }
  small { color:#8fa49a; }
</style>
</head>
<body>
<main>
  <h1>Email di sollecito — esempi</h1>
  <p>Dati sintetici (Anna Rossi, quota 4,20 €, dicembre 2026). Nessun dato reale.</p>
  <ul>
    ${links
      .map(
        (link) =>
          `<li><a href="${link.file}"><span><strong>${link.kind}</strong><br><small>${link.subject}</small></span><span>apri →</span></a></li>`,
      )
      .join("\n    ")}
  </ul>
</main>
</body>
</html>
`;

fs.writeFileSync(path.join(outputDir, "index.html"), index, "utf8");
console.log(JSON.stringify(links, null, 2));
