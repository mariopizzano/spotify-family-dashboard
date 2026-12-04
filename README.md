# Spotify Family Dashboard

A self-hosted web dashboard for running a shared **Spotify Premium Family** plan without spreadsheets. It splits a configurable monthly plan cost equally across members, generates monthly charges, records payments (including partial ones), keeps running balances, and sends Italian email reminders before, on and after each due date. Members get their own portal to see what they owe and to report a payment for admin approval.

[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node.js 24](https://img.shields.io/badge/node-24-brightgreen.svg)](https://nodejs.org/)

> **Disclaimer:** Not affiliated with Spotify. Spotify is a trademark of Spotify AB.

## Features

- **Members** — `ADMIN` and `MEMBER` accounts created by an admin, or by optional self-registration when the admin opens it from Settings. The admin is part of the family plan and receives a share too. Suspension revokes sessions immediately; every member has a live balance.
- **Equal split of a configurable monthly plan cost** — the plan price is stored in euro cents and split equally across **every active account, admin included**. The remainder (at most one cent per account) goes to the earliest members by join date. The split is recalculated automatically whenever the family changes, paid quotas included, so early joiners never stay locked to a higher price.
- **Monthly periods and charges** — create a period for a year/month, generate one charge per active member, adjust the due date, regenerate safely when membership changes, and close a period when it is done.
- **FIFO payment allocation** — every payment is applied to the member's oldest unpaid charges first. Any excess over the current debt is reported as `unallocatedCents` and is not attached to a charge.
- **Partial payments** — charges move through `PENDING` → `PARTIAL` → `PAID`; waiving a charge is supported.
- **Balances** — positive balance means the member still owes money; member lists and the dashboard aggregate charged, paid and outstanding amounts.
- **Member portal** — members see their summary, charges and payment history, and can self-report a payment (bank, cash or other) for admin review.
- **Admin approval of reported payments** — approve with optional corrections (amount, date, method, notes) or reject with a note; the member is notified by email.
- **Payment history** — filterable by member, date range and method, with pagination.
- **CSV export** — export the filtered payment history as a semicolon-separated UTF-8 CSV.
- **Italian email reminders with an automatic schedule** — a daily in-process scheduler sends `before`, `due` and `after` reminders based on configurable offsets, with per-charge/per-day deduplication. Rendered examples: [`docs/email-examples/index.html`](docs/email-examples/index.html).
- **Email log** — every invite, reset, reminder, confirmation, rejection and test email is recorded with status (`QUEUED`, `SENT`, `FAILED`), error text and metadata.
- **Settings** — plan name and cost, billing day, due day, reminder offsets, IBAN and account holder, cash payments, payment instructions, sender address and reply-to, plus a switch to open or close public self-registration, all editable from the admin UI.
- **Dark and light UI** — responsive React interface with a persisted theme toggle.
- **SQLite backups** — consistent `VACUUM INTO` snapshots, gzip-compressed, with retention; also available as a CLI command.

## Screenshots

| Dashboard | Members |
| --- | --- |
| ![Admin dashboard](docs/screenshots/dashboard.png) | ![Members list](docs/screenshots/members.png) |

| Periods | Payments |
| --- | --- |
| ![Monthly periods](docs/screenshots/periods.png) | ![Payment history](docs/screenshots/payments.png) |

| Member portal | Settings |
| --- | --- |
| ![Member portal](docs/screenshots/member-portal.png) | ![Settings](docs/screenshots/settings.png) |

All screenshots use synthetic data and an example domain. See [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) for the capture guide.

## Architecture

```text
                    HTTPS (Let's Encrypt)
  Browser  ───────────────────────────────►  Reverse proxy
  (React SPA)                                 (Nginx Proxy Manager,
                                              Caddy, nginx, …)
                                                    │ HTTP :3000
                                                    ▼
                                      ┌─────────────────────────────┐
                                      │ Node.js 24 / Express 5      │
                                      │                             │
                                      │  • serves built React SPA   │
                                      │    (web/dist)               │
                                      │  • REST API under /api      │
                                      │  • in-process scheduler     │
                                      │      – 08:00 reminders      │
                                      │      – 03:00 backup         │
                                      └──────────┬──────────┬───────┘
                                                 │          │
                                       SQLite ◄──┘          └──► SMTP
                                    data/app.db                 (AWS SES or any
                                                 │               SMTP server)
                                                 ▼
                                        data/backups/*.gz
```

The Express process serves both the API and the production SPA, so a single container is enough. The scheduler runs inside the same process; there is no external queue or worker. Email delivery is best-effort: failures are logged in the email log and never break the request.

## Tech stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 24, TypeScript 5 (strict) |
| Backend | Express 5, Prisma 6, SQLite, Zod |
| Auth | Hashed session tokens, httpOnly cookie, bcryptjs |
| Email | Nodemailer (SMTP; AWS SES compatible) |
| Jobs | node-cron (in-process), date-fns / date-fns-tz |
| Frontend | React 19, React Router 7, Vite, Tailwind CSS 4 |
| Data fetching | TanStack Query |
| Charts | Recharts |
| Tests | Vitest + Supertest (server), Playwright (web, optional) |
| Deploy | Docker Compose, Proxmox LXC, Nginx Proxy Manager |

## Quick start with Docker Compose

Requirements: Docker Engine with the Compose plugin.

```bash
cp .env.example .env
# Edit .env: set ADMIN_PASSWORD, APP_URL, SMTP_* and PAYMENT_* values.

docker compose up -d --build
```

Open <http://localhost:3000>. The container runs migrations and the idempotent seed automatically on every start, so the first admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` is created for you. Check readiness with:

```bash
curl http://localhost:3000/api/health
```

Data and backups are stored in `./data` on the host via the Compose volume.

> On PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

## Development

Requirements: Node.js 24 (minimum 22.12) and npm.

```bash
cp .env.example server/.env
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to the API on port 3000. The server reads `server/.env` during local development; do not commit it.

> The example file is production-oriented. For local development set `NODE_ENV=development` and `APP_URL=http://localhost:5173` in `server/.env`. A production `NODE_ENV` marks the session cookie `Secure`, which is intended for HTTPS; browsers often exempt localhost, but the development setting avoids surprises.

## Environment variables

Copy `.env.example` and fill in your own values. Never commit the real `.env`.

| Variable | Required | Description | Safe example |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development`, `test` or `production`. Docker sets `production`. | `production` |
| `PORT` | No | HTTP port for the Node process. | `3000` |
| `APP_URL` | Yes in production | Public base URL used in email links and the Origin check. Must match the URL users open. | `https://spotify.example.com` |
| `DATABASE_URL` | No | SQLite connection string. Relative paths resolve from `server/prisma/` (so `file:../data/app.db` becomes `server/data/app.db`). Compose overrides it. | `file:../data/app.db` |
| `ADMIN_EMAIL` | First boot | Email of the initial admin created by the seed. | `admin@example.com` |
| `ADMIN_NAME` | No | Display name of the initial admin. | `Admin` |
| `ADMIN_PASSWORD` | Recommended | Initial admin password. If omitted, the seed generates one and prints it to the logs. | `a-long-unique-password` |
| `SMTP_HOST` | For email | SMTP server hostname. Sending is disabled when host, user or password is missing. | `email-smtp.eu-central-1.amazonaws.com` |
| `SMTP_PORT` | No | SMTP port. `587` for STARTTLS, `465` for implicit TLS. | `587` |
| `SMTP_SECURE` | No | `true` for implicit TLS (port 465), `false` for STARTTLS (port 587). | `false` |
| `SMTP_USER` | For email | SMTP username, not an AWS access key. | `SMTP_USERNAME` |
| `SMTP_PASS` | For email | SMTP password. | `SMTP_PASSWORD` |
| `MAIL_FROM` | For email | Sender address. It must belong to a domain verified in your email provider. | `spotify@example.com` |
| `MAIL_REPLY_TO` | No | Optional reply-to address. | `admin@example.com` |
| `PAYMENT_IBAN` | No | IBAN shown to members in reminders and the portal. Also editable in Settings. | `IT00X0000000000000000000000` |
| `PAYMENT_HOLDER` | No | Account holder shown with the IBAN. | `Example Name` |
| `TZ` | No | Process timezone. Defaults to `Europe/Rome`. | `Europe/Rome` |
| `BACKUP_DIR` | No | Directory for compressed SQLite snapshots. Compose uses `/app/data/backups`. | `./data/backups` |
| `BACKUP_KEEP` | No | Number of most recent backups to keep. | `14` |

Settings such as plan name, cost, billing/due days, reminder offsets, sender address and payment details are stored in the database and can be changed from the admin UI. The `PAYMENT_*`, `MAIL_FROM` and `MAIL_REPLY_TO` variables only seed the initial values.

## Email and AWS SES notes

- Verify the **sender domain** (or at least the sender address) in Amazon SES. `MAIL_FROM` must use a verified identity; a mismatch is rejected by SES.
- While the SES account is in the **sandbox**, you can only send to verified recipient addresses. Request production access before inviting real members.
- Use SMTP credentials generated in SES, not IAM access keys. Port **587** with `SMTP_SECURE=false` (STARTTLS) is the common setup; port **465** uses `SMTP_SECURE=true`.
- The sender address can also be changed from Settings, but it must stay on the verified domain.
- Send a test message from the Settings page (or `POST /api/mail/test`) and check the email log for delivery status and SMTP errors.
- If `SMTP_HOST`, `SMTP_USER` or `SMTP_PASS` is missing, the app still works but email rows are logged as `FAILED` with a configuration error.

## Deployment

The recommended setup is a small Debian LXC container on Proxmox, Docker Compose, Tailscale for private networking and Nginx Proxy Manager for TLS. See [docs/DEPLOY.md](docs/DEPLOY.md) for the full walkthrough, including reverse proxy options, updates, backups and troubleshooting.

## Data, backups and restore

- The SQLite database lives at `data/app.db` on the host (mounted to `/app/data` in the container).
- `npm --workspace server run backup` (or `npm run backup` from inside `server/`) creates a consistent snapshot with `VACUUM INTO`, compresses it to `app-<timestamp>.db.gz` and removes backups beyond `BACKUP_KEEP`. In Docker:

  ```bash
  docker compose exec app npm --workspace server run backup
  ```

- The scheduler also runs a backup every day at **03:00** in the configured timezone.
- To restore: stop the app, decompress the chosen snapshot over `data/app.db`, make sure the file is writable by UID/GID `1000`, then start the app again. Keep a copy of the current database before restoring.

## API

All endpoints live under `/api`. Authentication uses the httpOnly `sfd_session` cookie. Money is always an integer number of euro cents and dates are ISO 8601 strings. See [docs/API.md](docs/API.md) for the complete reference.

## Security notes

- Sessions are random tokens stored **hashed** in the database and sent in an httpOnly, SameSite=Lax cookie; the cookie is `Secure` in production.
- Passwords are hashed with bcrypt. Password reset tokens expire after 2 hours; invites after 7 days.
- Login is rate-limited to 10 attempts per 15 minutes per IP; forgot-password to 5 per hour per IP.
- **No public registration by default.** The admin can open self-registration from Settings; new accounts become `ACTIVE` members and are added to the current open period, and the admin can close registration again or suspend a member at any time.
- Always run behind HTTPS. The production cookie is only sent over HTTPS, and email links use `APP_URL`.
- Keep secrets in environment variables or a local `.env` with restrictive permissions. Never commit them.
- Suspending a member deletes their sessions immediately.
- Public self-registration is disabled by default. If you enable it from Settings, monitor new accounts and close it again when the group is complete.

## Roadmap

- PDF receipts for payments.
- Multiple plans / plan templates.
- Internationalization beyond the current Italian UI and emails.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, scripts, code style and the pull request checklist. Please report security issues privately as described in [SECURITY.md](SECURITY.md); do not open a public issue for them.

## License

MIT © Mario Pizzano. See [LICENSE](LICENSE).

Not affiliated with Spotify. Spotify is a trademark of Spotify AB.
