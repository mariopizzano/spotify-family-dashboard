# Screenshots guide

The README links to four screenshots in this directory:

| File | Page | Route |
| --- | --- | --- |
| `dashboard.png` | Admin dashboard | `/` |
| `members.png` | Members list | `/members` |
| `member-portal.png` | Member portal | `/me` |
| `settings.png` | Settings | `/settings` |

The binary files are maintained separately and may not be present in every checkout. This guide explains how to produce clean, privacy-safe screenshots and how to replace them.

## 1. Use a disposable database

Never capture screenshots against a real deployment or with real member data. Use a local development database:

```bash
cp .env.example server/.env
```

In `server/.env`, set at least:

```dotenv
NODE_ENV=development
DATABASE_URL=file:../data/screenshots.db
APP_URL=http://localhost:5173
ADMIN_EMAIL=admin@example.com
ADMIN_NAME=Admin
ADMIN_PASSWORD=admin-demo-password
PAYMENT_IBAN=IT00X0000000000000000000000
PAYMENT_HOLDER=Example Name
```

Then create the schema, the admin and the demo data:

```bash
npm install
npm run db:migrate
npm run db:seed

# Demo data: five members, five months of periods/charges, payments,
# reports and email-log entries, all with fictional data.
cd server
npx tsx prisma/seed-demo.ts
cd ..
```

If your checkout exposes the demo seed as an npm script, the equivalent is:

```bash
npm --workspace server run db:seed:demo
```

The demo seed:

- creates five `ACTIVE` members with `@example.com` addresses;
- creates five monthly periods with a realistic mix of paid, partial and unpaid charges;
- adds payments, a pending report, a rejected report and email-log entries;
- sets the plan to `20.99 €` with a placeholder IBAN and neutral instructions;
- renames/relabels the local admin to `admin@example.com` but **keeps its existing password**;
- gives every demo member the password `demo-password-123`.

> Never run the demo seed against production. It overwrites settings and adds fake members, payments and reports.

To start over, stop the app, delete `server/data/screenshots.db` (`Remove-Item` on PowerShell) and repeat the commands.

## 2. Start the app

```bash
npm run dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api` to port 3000. No SMTP configuration is required for screenshots.

## 3. Log in

- **Admin:** `admin@example.com` with the `ADMIN_PASSWORD` from `server/.env`.
- **Member:** `davide.greco@example.com` with `demo-password-123` (any demo member works; Davide has both an unpaid charge and a pending report).

## 4. Capture

- Viewport: **1440 × 900** CSS pixels.
- Zoom: **100%**.
- Theme: pick **one** (dark or light) and use it for all four screenshots. The app defaults to dark.
- Browser: a clean profile with no extensions, no bookmarks bar and no personal tabs. Hide the OS taskbar.
- Wait for data to finish loading; avoid skeleton placeholders.
- Use the viewport screenshot, not a full-page capture, so the layout matches the README table.
- Do not show devtools, toasts, modals or validation errors unless the screenshot is specifically about them.

Suggested pages:

| File | Route | What to show |
| --- | --- | --- |
| `dashboard.png` | `/` | Totals, 12-month chart, upcoming charges, recent payments, top debtors. |
| `members.png` | `/members` | Five demo members with a mix of balances and statuses. |
| `member-portal.png` | `/me` | Balance, next due date, charges, pending report, payment instructions. |
| `settings.png` | `/settings` | Plan, billing, payment and email sections. |
| `login.png` (optional) | `/login` | Clean login card. |
| `periods.png` (optional) | `/periods` | A period with paid, partial and pending charges. |
| `payments.png` (optional) | `/payments` | Filtered list with allocations. |
| `reports.png` (optional) | `/reports` | Pending report and review actions. |
| `emails.png` (optional) | `/emails` | Email log with sent and failed examples. |

## 5. Naming and file rules

- Lowercase kebab-case: `member-portal.png`, `email-log.png`.
- PNG format, sRGB, 1440×900 (or the same aspect ratio for optional pages).
- Keep each file under ~500 KB; optimize with `pngquant`, `oxipng` or Squoosh.
- Use the exact four filenames referenced by the README for the main set.
- Do not include timestamps that will look stale in a year; prefer the current month only if it helps the dashboard.

## 6. Privacy checklist

Before committing a screenshot:

- [ ] No real names, email addresses, Spotify accounts or avatars.
- [ ] No real IBAN, account holder, domain, server IP or Tailscale IP.
- [ ] No browser tabs, bookmarks, notifications or OS usernames.
- [ ] No tokens, cookies, query strings with secrets, or admin passwords.
- [ ] All data is fictional and uses `example.com` / placeholder IBANs.
- [ ] The same theme and viewport are used across the set.

If a real value slips in, retake the screenshot; do not blur it and commit the original.

## 7. Replacing the screenshots

1. Save the new files over the existing names in `docs/screenshots/`.
2. Verify the README links still resolve:

   ```text
   docs/screenshots/dashboard.png
   docs/screenshots/members.png
   docs/screenshots/member-portal.png
   docs/screenshots/settings.png
   ```

3. If you add a new optional page, add a row to the table in `README.md`.
4. Commit the images together with any README change.
5. Keep `docs/screenshots/.gitkeep` so the directory exists even when the images are not committed.

```bash
git add docs/screenshots/*.png docs/screenshots/.gitkeep README.md
git commit -m "docs: refresh screenshots"
```
