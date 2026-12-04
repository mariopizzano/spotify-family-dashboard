# Contributing

Thanks for taking the time to improve the Spotify Family Dashboard. This project is a small self-hosted app, so the goal is to keep changes focused, readable and easy to deploy.

## Before you start

- Read [`docs/CONTRACT.md`](docs/CONTRACT.md) — it is the source of truth for the API, business rules and file ownership.
- Check existing issues and pull requests to avoid duplicate work.
- For security issues, **do not open a public issue**; follow [`SECURITY.md`](SECURITY.md).
- Never commit real credentials, IBANs, personal email addresses, domains, server IPs or member data.

## Requirements

- Node.js **24** recommended (minimum `22.12`, see `package.json`).
- npm (the repository uses npm workspaces).
- Docker, only if you want to test the production image.
- Playwright browsers, only for the optional end-to-end tests.

## Setup

```bash
cp .env.example server/.env
# Fill in values. For UI work, SMTP can stay empty.
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

- API: <http://localhost:3000>
- Web (Vite): <http://localhost:5173>, proxying `/api` to port 3000.
- The server reads `server/.env` during local development. Set `NODE_ENV=development` and `APP_URL=http://localhost:5173` there; a production `NODE_ENV` marks the session cookie `Secure` and is intended for HTTPS, which can break login over plain HTTP.
- The seed creates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the API and Vite together. |
| `npm run dev:server` | Runs only the API with `tsx watch`. |
| `npm run dev:web` | Runs only Vite. |
| `npm run build` | Builds the web app and the server. |
| `npm start` | Starts the built server. |
| `npm test` | Server unit/integration tests (Vitest + Supertest). |
| `npm run test:e2e` | Playwright tests for the web app. |
| `npm run lint` | ESLint for server and web. |
| `npm run typecheck` | TypeScript checks for server and web. |
| `npm run db:generate` | Generates the Prisma client. |
| `npm run db:migrate` | Creates/applies a development migration. |
| `npm run db:deploy` | Applies committed migrations (used in production). |
| `npm run db:seed` | Creates the initial admin and settings row. |
| `npm --workspace server run backup` | Writes a compressed SQLite snapshot. |

After changing `server/prisma/schema.prisma`, create a migration and regenerate the client:

```bash
npm --workspace server run db:migrate -- --name describe_the_change
npm run db:generate
```

Commit both the schema change and the generated migration files. Do not edit generated Prisma client files by hand.

## Project layout

```text
server/                 Express API, Prisma, jobs, mail
  prisma/               schema, migrations, seed
  src/auth/             sessions and auth routes
  src/members/          member management
  src/billing/          periods, charges, payments, reports, dashboard
  src/me/               member portal endpoints
  src/mail/             transport and Italian templates
  src/jobs/             scheduler, reminders, backups
  src/settings/         settings service and routes
  src/lib/              shared HTTP, dates, money, schemas
web/                    React SPA
  src/features/admin/   admin pages
  src/features/auth/    login, invite, password reset
  src/features/member/  member portal
  src/components/       shared UI and layout
  src/api/              fetch client and query helpers
docs/                   contract, deployment, API, screenshots
deploy/                 Proxmox and reverse-proxy helpers
```

## Code style

### General

- TypeScript is **strict** in both workspaces. Avoid `any`; prefer precise types and Zod inference.
- **User-facing strings are Italian.** Code, identifiers, comments, commit messages and documentation are **English**.
- Keep the existing formatting: 2 spaces, double quotes in TypeScript, trailing commas where the formatter/linter expects them.
- Prefer small, focused modules over large files.
- Do not add a dependency for something the standard library or an existing package already does.

### Money

- Money is always an **integer number of euro cents**. Never use floats.
- Parse UI input to cents at the boundary (`parseEuroToCents` in `web/src/features/admin/lib.ts`).
- Format only for display (`formatCents` on the server, `formatMoney` on the web).
- When splitting, preserve the total: the remainder goes one cent at a time to the earliest members.

### Dates and timezones

- Dates cross the API as ISO 8601 strings.
- Business dates use `settings.timezone` (default `Europe/Rome`) via the helpers in `server/src/lib/dates.ts`.
- Do not use naïve `Date` math for due dates, reminders, month boundaries or day keys.
- Reminder kinds are `before`, `due`, `after` and `manual`.

### API and validation

- Validate every body and query with Zod (`parseBody`, `parseQuery`).
- Throw `ApiError` helpers from `server/src/lib/http.ts`; never return stack traces.
- Use `requireAuth`, `requireAdmin` and `requireActive` from `server/src/auth/session.ts`.
- Preserve the error envelope `{ error: { code, message, details? } }`.
- Keep the API contract in sync with [`docs/CONTRACT.md`](docs/CONTRACT.md) and [`docs/API.md`](docs/API.md).
- Paginated endpoints use `{ items, total, page, pageSize }` with `page=1`, `pageSize=50` defaults and a maximum of `200`.

### Database and business logic

- Keep status values in sync with `server/src/lib/constants.ts`; SQLite stores them as strings.
- Payment allocation is FIFO and must stay transactional. Deleting a payment must reverse its allocations and recompute charges.
- Regenerating a period must never delete charges that have payments.
- Never log passwords, tokens, cookies, SMTP credentials or full personal data.

### Frontend

- React function components with hooks; data fetching through TanStack Query.
- Reuse the shared UI components (`web/src/components/ui`) and CSS variables for theming.
- Every page must work in both dark and light themes and remain usable on mobile.
- Keep Italian labels and messages consistent with the existing pages.
- Respect accessibility basics: labels for inputs, button text or `aria-label`, keyboard-accessible dialogs.

## Tests

- Add or update tests for business logic changes (split, allocation, balances, reminders, reports).
- Run before opening a pull request:

  ```bash
  npm run lint
  npm run typecheck
  npm test
  npm run build
  ```

- End-to-end tests are optional but welcome for UI flows:

  ```bash
  npx playwright install
  npm run test:e2e
  ```

- Keep tests independent of the real network, real SMTP and the production database.

## Pull request checklist

- [ ] The change is focused and described clearly.
- [ ] `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass.
- [ ] New behaviour has tests, or the PR explains why not.
- [ ] Money is handled in integer cents.
- [ ] Dates use the timezone helpers.
- [ ] User-facing text is Italian; code and docs are English.
- [ ] The API and docs are updated together (`docs/CONTRACT.md` only if the contract truly changes).
- [ ] No secrets, real IBANs, personal emails, domains or server IPs are included.
- [ ] Database changes include a committed migration.
- [ ] `README.md` / `docs/` are updated when setup, configuration or behaviour changes.
- [ ] Screenshots, if included, use fictional data (see [`docs/SCREENSHOTS.md`](docs/SCREENSHOTS.md)).

## Commit messages

Use short, imperative messages, optionally with a Conventional Commits prefix:

```text
feat: add CSV export filters
fix: recompute charge status after payment deletion
docs: document Tailscale TUN setup
```

By contributing you agree that your work is released under the MIT license.
