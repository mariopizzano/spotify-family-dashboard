# Internal contract — Spotify Family Dashboard

This document is the single source of truth for the API, business rules and file
ownership during development. The public README explains the product; this file
explains how the pieces fit together.

## Golden rules

- Money is always an **integer number of euro cents**. Never floats.
- Dates cross the API as **ISO 8601 strings**. The app timezone is
  `settings.timezone` (default `Europe/Rome`).
- All routes are mounted under `/api` (see `server/src/routes.ts`).
- Auth is a random session token stored **hashed** in `Session`, sent as the
  httpOnly cookie `sfd_session`. Use `requireAuth` / `requireAdmin` from
  `server/src/auth/session.ts`.
- Validate every input with Zod and throw `ApiError` helpers from
  `server/src/lib/http.ts`. Never leak stack traces in production.
- Italian user-facing strings; English code, comments and docs.
- The public repository must never contain real credentials or personal data.

## Data model

See `server/prisma/schema.prisma`. Status fields are strings:

- `User.role`: `ADMIN | MEMBER`
- `User.status`: `ACTIVE | INVITED | SUSPENDED`
- `BillingPeriod.status`: `OPEN | CLOSED`
- `Charge.status`: `PENDING | PARTIAL | PAID | WAIVED`
- `Payment.method`: `BANK | CASH | OTHER`
- `PaymentReport.status`: `PENDING | APPROVED | REJECTED`
- `EmailLog.status`: `QUEUED | SENT | FAILED`

## Business rules

### Split

Monthly charge for each active member = equal split of
`settings.monthlyCostCents` with the remainder (1 cent per member) assigned to
the first members sorted by `joinedAt ASC, id ASC`. Use `splitCents()` from
`server/src/lib/money.ts`.

Only `User.status === "ACTIVE"` accounts receive charges, regardless of
`joinedAt`: the admin explicitly chooses the month to bill, so creating a past
period fills it with the family that is active today. `ADMIN` accounts are
family-plan members too: the admin is included in the split and receives a
charge like every other active account.

A plan is rarely full from day one, so the split follows the members that are in
it **right now**: registration, invite acceptance, suspension, reactivation and
join-date changes automatically re-split the current `OPEN` period through
`regeneratePeriod()`. Re-splitting re-prices **every** charge, including already
paid ones, so the quotas always add up to the plan cost. When a paid quota
shrinks, the covering payment is reduced by the same amount as well: the
difference is never kept as credit. A charge for a member who left is deleted
when unpaid, or waived (kept as history, excluded from totals) when paid.

`POST /api/periods/:id/generate` applies the same logic on demand.

### Payment allocation

Payments are allocated **FIFO** to the member's oldest unpaid charges
(`status IN (PENDING, PARTIAL)`, `waived = false`) ordered by **billing period**
(`period.year ASC, period.month ASC`), then `dueDate ASC, createdAt ASC`. The
order follows the month the charge refers to, not when the row was created: a
November period created today is still paid before December. A payment can
exceed the debt: the excess is stored as an unallocated payment
(`unallocatedCents` in the response). Never allocate to `WAIVED` or already
`PAID` charges.

When allocating, write `PaymentAllocation` rows and update
`Charge.paidCents` + `Charge.status`:

- `paidCents = 0` → `PENDING`
- `0 < paidCents < amountCents` → `PARTIAL`
- `paidCents >= amountCents` → `PAID`

Deleting a payment must reverse its allocations and recompute the same fields.

### Balance

`balanceCents` is the amount due **now**: it sums
`charge.amountCents - charge.paidCents` for non-waived charges whose due date is
inside the debt window, i.e. from `settings.debtLeadDays` days before `dueDate`
onwards. Quotas are created on `settings.billingDay` and stay visible for the
whole month, but they do not count as debt before that window, so an early
payment can be recorded against a future quota without making the member look
like a debtor. Positive means the member owes money.

`chargedCents`, `paidCents` and `openCharges` in the member DTO remain lifetime
totals, independent of the debt window.

### Reminders

The scheduler runs daily at 08:00 `Europe/Rome`:

- Ensure the current month period exists when the local day is `>=
  settings.billingDay`.
- A quota counts as debt from `dueDate - settings.debtLeadDays` days (default
  `3`: with a due date on the 18th it starts on the 15th).
- For each unpaid charge, compute the reminder kind:
  - `before` when today is `dueDate - N` days for any `N` in
    `settings.reminderBeforeDays`
  - `due` when today is the due date
  - `after` when today is `dueDate + N` days for any `N` in
    `settings.reminderAfterDays`
- Deduplicate with `EmailLog.dedupeKey =
  reminder:<chargeId>:<kind>:<yyyy-mm-dd>` (unique index). If the row exists,
  skip.
- Only increment `Charge.reminderCount` / `lastReminderAt` when the mail was
  actually sent.

### Periods

- `dueDate` is `settings.dueDay` of the period month at 12:00 local time
  (`zonedDateTime`). If the day does not exist, clamp to the last day.
- `label` is the Italian month name + year (e.g. `Dicembre 2026`).
- Regeneration must be safe: never delete charges that have payments; add
  missing members; update `amountCents` only for charges with `paidCents = 0`
  and `waived = false`.

## API

All responses are JSON. Errors use
`{ "error": { "code": string, "message": string, "details"?: unknown } }`.

### Auth

| Method | Path | Auth | Body / query | Response |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | public | `{email, password}` | `{user}` + session cookie |
| POST | `/auth/logout` | user | – | `204` |
| GET | `/auth/me` | user | – | `{user}` |
| POST | `/auth/forgot-password` | public | `{email}` | `204` (always, no user enumeration) |
| POST | `/auth/reset-password` | public | `{token, password}` | `204` |
| GET | `/auth/invite?token=` | public | – | `{email, name}` |
| POST | `/auth/accept-invite` | public | `{token, password}` | `{user}` + session cookie |
| POST | `/auth/change-password` | user | `{currentPassword, newPassword}` | `204` |
| GET | `/auth/registration` | public | - | `{open, planName}` |
| POST | `/auth/register` | public | `{name, email, password}` | `{user}` + session cookie |

Login rules: only `status === "ACTIVE"`; generic error message; rate limit
10 attempts / 15 minutes / IP. Forgot-password rate limit 5 / hour / IP.

### Members (admin)

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/members` | `?q=&status=` | `{members: Member[]}` |
| POST | `/members` | `{name, email, spotifyName?, joinedAt?}` | `201 {member, inviteSent}` |
| GET | `/members/:id` | – | `{member, charges, payments, reports}` |
| PATCH | `/members/:id` | partial member | `{member}` |
| DELETE | `/members/:id` | – | `204` (soft: status `SUSPENDED`) |
| POST | `/members/:id/invite` | – | `{sent}` |
| POST | `/members/:id/reset-password` | – | `{sent}` |

`Member` = `User` + `{ balanceCents, chargedCents, paidCents, openCharges,
lastPaymentAt }`. New members start as `INVITED`; accepting the invite sets
`ACTIVE`.

### Settings

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/settings/public` | user | `{payment}` subset for the member portal |
| GET | `/settings` | admin | `{settings}` |
| PUT | `/settings` | admin | partial update, returns `{settings}` |

`settings.reminderBeforeDays` / `reminderAfterDays` are arrays in the API and
comma-separated strings in the database. `settings.registrationOpen` controls
the public self-registration endpoint; when true, a new `ACTIVE` member is
created and added to the current open period.

### Periods (admin)

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/periods` | – | `{periods: Period[]}` |
| POST | `/periods` | `{year, month}` | `201 {period}` |
| GET | `/periods/:id` | – | `{period: PeriodDetail}` |
| PATCH | `/periods/:id` | `{notes?, dueDate?}` | `{period}` |
| POST | `/periods/:id/generate` | – | `{period}` |
| POST | `/periods/:id/close` | – | `{period}` |
| DELETE | `/periods/:id` | – | `204` only when no payments exist |

`Period` = period row + `{ chargeCount, paidCount, pendingCount,
collectedCents, expectedCents }`.
`PeriodDetail` = `Period` + `{ charges: Charge[] }` (charges include `user`).

### Charges (admin)

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/charges` | `?periodId=&userId=&status=` | `{charges}` |
| PATCH | `/charges/:id` | `{amountCents?, waived?}` | `{charge}` |
| POST | `/charges/:id/remind` | – | `{sent}` |

### Payments (admin)

| Method | Path | Body / query | Response |
| --- | --- | --- | --- |
| GET | `/payments` | `?userId=&from=&to=&method=&page=&pageSize=` | `{items, total, page, pageSize}` |
| POST | `/payments` | `{userId, amountCents, paidAt, method, reference?, notes?}` | `{payment, unallocatedCents}` |
| DELETE | `/payments/:id` | – | `204` |
| GET | `/payments/export.csv` | same filters | CSV download |

On a successful payment, send `sendPaymentConfirmedEmail` best-effort.

### Reports

| Method | Path | Auth | Body | Response |
| --- | --- | --- | --- | --- |
| GET | `/reports` | admin | `?status=` | `{reports}` |
| POST | `/reports/:id/approve` | admin | `{amountCents?, paidAt?, method?, notes?}` | `{payment}` |
| POST | `/reports/:id/reject` | admin | `{adminNote?}` | `{report}` |
| POST | `/me/reports` | member | `{amountCents, paidAt, method, chargeId?, note?}` | `201 {report}` |

Reports cannot be approved twice. Rejection sends `sendPaymentRejectedEmail`.

### Member portal

| Method | Path | Response |
| --- | --- | --- |
| GET | `/me/summary` | `MeSummary` (see `web/src/types.ts`) |
| GET | `/me/charges` | `{charges}` |
| GET | `/me/payments` | `{payments}` |

`MeSummary` includes `user`, `balanceCents`, `outstandingCents`,
`totalChargedCents`, `totalPaidCents`, `nextDueDate`, `charges`, `payments`,
`reports`, `payment` (public payment instructions).

### Dashboard (admin)

`GET /dashboard` returns exactly `DashboardData` from `web/src/types.ts`.

### Mail (admin)

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| GET | `/mail/log` | `?type=&status=&userId=&page=&pageSize=` | `{items, total, page, pageSize}` |
| POST | `/mail/test` | `{to?}` | `{sent, error?}` |

## File ownership (parallel work)

Do **not** edit files outside your scope. The main agent owns the glue:
`package.json`, `server/tsconfig.json`, `server/prisma/**`, `server/src/{env,db,app,routes,index}.ts`,
`server/src/lib/**`, `server/src/auth/{session,tokens,types}.ts`,
`server/src/settings/**`, `server/src/jobs/backup.ts`, `web/src/{main,App}.tsx`,
`web/src/styles.css`, `web/src/types.ts`, `web/src/api/**`, `web/src/auth/**`,
`web/src/lib/**`, `web/src/components/**`, `Dockerfile`, `docker-compose.yml`,
`deploy/**`, `.github/**`.

Owned by subagents:

- **Auth & members:** `server/src/auth/routes.ts`, `server/src/auth/service.ts`,
  `server/src/members/**`.
- **Billing & jobs:** `server/src/billing/**`, `server/src/me/**`,
  `server/src/jobs/scheduler.ts`, `server/src/jobs/reminders.ts`.
- **Mail:** `server/src/mail/**`.
- **Frontend admin:** `web/src/features/admin/**`.
- **Frontend auth & member:** `web/src/features/auth/**`,
  `web/src/features/member/**`.

## Commands

```bash
npm run typecheck        # server + web
npm run lint
npm run build
npm test                 # server tests (Vitest)
npm run dev              # api on :3000 + vite on :5173
```
