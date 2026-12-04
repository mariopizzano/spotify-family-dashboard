# API reference

The API is served by the same Node process as the web app. All routes are mounted under `/api`.

- Public base URL: `https://spotify.example.com/api` (local development: `http://localhost:3000/api`).
- Requests and responses are JSON unless noted otherwise.
- Money is always an **integer number of euro cents**. Never send decimals.
- Dates and timestamps are **ISO 8601 strings** (`2026-12-18` or `2026-12-18T12:00:00.000Z`). Date-only input is accepted where the schema says so.
- The application timezone is `settings.timezone` (default `Europe/Rome`). Due dates and reminders use it.

## Authentication

Authentication uses a random session token stored **hashed** in the database and sent as an httpOnly cookie named `sfd_session`.

- Successful login and invite acceptance set the cookie automatically.
- The cookie is `SameSite=Lax`, `Path=/`, and `Secure` when `NODE_ENV=production`.
- Sessions last 30 days and are renewed automatically when fewer than 7 days remain.
- Public self-registration is **disabled by default**. When an admin enables it, anyone with the `/register` link can create an `ACTIVE` member account, which is added to the current open period. Disable it again from Settings when you are done. Send the cookie with every authenticated request; browser clients do this automatically.

Auth levels used below:

| Level | Meaning |
| --- | --- |
| `public` | No session required. |
| `user` | Any authenticated user (`ADMIN` or `MEMBER`). |
| `active` | Authenticated and `status === "ACTIVE"`. |
| `admin` | Authenticated with `role === "ADMIN"`. |

## Errors

Every error uses the same envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dati non validi",
    "details": []
  }
}
```

`message` is user-facing Italian. `details` is optional (typically Zod issues). Stack traces are never returned in production.

| Status | Typical code | Meaning |
| --- | --- | --- |
| `400` | `BAD_REQUEST`, `VALIDATION_ERROR` | Invalid body, query or token. |
| `401` | `UNAUTHORIZED` | Missing, invalid or expired session, or bad login. |
| `403` | `FORBIDDEN`, `BAD_ORIGIN` | Wrong role/status, or a cross-origin write. |
| `404` | `NOT_FOUND` | Resource does not exist. |
| `409` | `CONFLICT`, `DUPLICATE` | Duplicate period/member, or an action already performed. |
| `429` | `TOO_MANY_REQUESTS` | Rate limit exceeded. |
| `500` | `INTERNAL_ERROR` | Unexpected server error. |

Successful `DELETE` and some `POST` endpoints return `204 No Content` with no body.

## Pagination

Paginated endpoints return:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 50
}
```

Query parameters: `page` (default `1`, minimum `1`) and `pageSize` (default `50`, minimum `1`, maximum `200`). `total` is the total number of matching rows, not the size of the current page.

## Rate limits

| Scope | Limit |
| --- | --- |
| All `/api` routes | 600 requests per minute per IP (10,000 in tests) |
| `POST /auth/login` | 10 attempts per 15 minutes per IP |
| `POST /auth/forgot-password` | 5 requests per hour per IP |
| `POST /me/reports` | 5 reports per day per member |

Rate-limit responses use the standard error envelope with status `429` and code `TOO_MANY_REQUESTS`.

## Endpoint overview

| Area | Endpoints |
| --- | --- |
| Health | `GET /health` |
| Auth | `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/invite`, `/auth/accept-invite`, `/auth/change-password` |
| Members | `/members`, `/members/:id`, `/members/:id/invite`, `/members/:id/reset-password` |
| Settings | `/settings`, `/settings/public` |
| Periods | `/periods`, `/periods/:id`, `/periods/:id/generate`, `/periods/:id/close` |
| Charges | `/charges`, `/charges/:id`, `/charges/:id/remind` |
| Payments | `/payments`, `/payments/:id`, `/payments/export.csv` |
| Reports | `/reports`, `/reports/:id/approve`, `/reports/:id/reject`, `/me/reports` |
| Member portal | `/me/summary`, `/me/charges`, `/me/payments` |
| Dashboard | `/dashboard` |
| Mail | `/mail/log`, `/mail/test` |

---

## Health

### `GET /health`

Auth: `public`.

Checks the database and returns service metadata.

```json
{
  "ok": true,
  "version": "1.0.0",
  "time": "2026-12-04T09:00:00.000Z"
}
```

---

## Auth

| Method | Path | Auth | Body / query | Success |
| --- | --- | --- | --- | --- |
| `POST` | `/auth/login` | `public` | `{ email, password }` | `200 { user }` + cookie |
| `POST` | `/auth/logout` | `user` | – | `204` |
| `GET` | `/auth/me` | `user` | – | `200 { user }` |
| `POST` | `/auth/forgot-password` | `public` | `{ email }` | `204` (always) |
| `POST` | `/auth/reset-password` | `public` | `{ token, password }` | `204` |
| `GET` | `/auth/invite` | `public` | `?token=` | `200 { email, name }` |
| `POST` | `/auth/accept-invite` | `public` | `{ token, password }` | `200 { user }` + cookie |
| `POST` | `/auth/change-password` | `user` | `{ currentPassword, newPassword }` | `204` |
| `GET` | `/auth/registration` | `public` | – | `{ open, planName }` |
| `POST` | `/auth/register` | `public` | `{ name, email, password }` | `201 { user }` + cookie |

Rules:

- Only `status === "ACTIVE"` users can log in. Every failure returns the same `401` message, so the API does not reveal whether the email exists.
- Emails are trimmed and lowercased. Passwords must be **8–128 characters**.
- Invite tokens are valid for **7 days**; password reset tokens for **2 hours**.
- `forgot-password` always returns `204`, even for unknown or inactive addresses (no user enumeration).
- `change-password` keeps the current device logged in and revokes every other session.
- `register` returns `403` when `settings.registrationOpen` is `false`, `409` for an existing email, and is rate-limited to 5 attempts per hour per IP. On success it creates an `ACTIVE` member, starts a session and adds the member to the current open period.

### Example — login

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "admin@example.com", "password": "your-password" }
```

```json
{
  "user": {
    "id": "clx...",
    "email": "admin@example.com",
    "name": "Admin",
    "role": "ADMIN",
    "status": "ACTIVE",
    "spotifyName": null,
    "joinedAt": "2026-01-01T00:00:00.000Z",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
```

### Example — invite lookup

```http
GET /api/auth/invite?token=invite-token
```

```json
{ "email": "member@example.com", "name": "Member Name" }
```

Invalid or expired tokens return `400 BAD_REQUEST`.

---

## Members

All member endpoints are admin-only. They only expose users with `role === "MEMBER"`.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| `GET` | `/members` | `?q=&status=` | `200 { members: Member[] }` |
| `POST` | `/members` | `{ name, email, spotifyName?, joinedAt? }` | `201 { member, inviteSent }` |
| `GET` | `/members/:id` | – | `200 { member, charges, payments, reports }` |
| `PATCH` | `/members/:id` | partial member | `200 { member }` |
| `DELETE` | `/members/:id` | – | `204` (soft suspend) |
| `POST` | `/members/:id/invite` | – | `200 { sent }` |
| `POST` | `/members/:id/reset-password` | – | `200 { sent }` |

Details:

- `q` is a case-insensitive substring match on **name or email**.
- `status` filters by `ACTIVE`, `INVITED` or `SUSPENDED`.
- The list includes the **admin account**, because the admin is part of the family plan and is billed like everyone else. The admin cannot be suspended or invited; these protections are enforced by the API and the UI.
- New members are created with status `INVITED`, a random unusable password, and an invite email. Accepting the invite sets them `ACTIVE`.
- `PATCH` accepts `name`, `email`, `spotifyName`, `notes`, `status`, `joinedAt`.
- `DELETE` is a soft delete: it sets status `SUSPENDED` and deletes all sessions. History is preserved.
- Suspending via `PATCH status: "SUSPENDED"` also revokes sessions.
- Duplicate email returns `409`.
- `inviteSent` / `sent` is `false` when SMTP is not configured or delivery fails; the operation itself still succeeds.

### Member object

```json
{
  "id": "clx...",
  "email": "member@example.com",
  "name": "Member Name",
  "role": "MEMBER",
  "status": "ACTIVE",
  "spotifyName": "spotify-user",
  "joinedAt": "2026-01-15T00:00:00.000Z",
  "createdAt": "2026-01-10T00:00:00.000Z",
  "balanceCents": 2099,
  "chargedCents": 12594,
  "paidCents": 10495,
  "openCharges": 1,
  "lastPaymentAt": "2026-11-20T00:00:00.000Z"
}
```

`balanceCents = chargedCents - paidCents` over non-waived charges. Positive means the member owes money.

### Example — create a member

```http
POST /api/members
Content-Type: application/json

{
  "name": "Member Name",
  "email": "member@example.com",
  "spotifyName": "spotify-user",
  "joinedAt": "2026-01-15"
}
```

```json
{
  "member": { "id": "clx...", "status": "INVITED", "...": "..." },
  "inviteSent": true
}
```

### Member detail

`GET /members/:id` returns the member plus up to 60 recent charges, payments and reports, each with related period/user data.

```json
{
  "member": { "...": "..." },
  "charges": [],
  "payments": [],
  "reports": []
}
```

---

## Settings

| Method | Path | Auth | Body | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/settings/public` | `user` | – | `200 { payment }` |
| `GET` | `/settings` | `admin` | – | `200 { settings }` |
| `PUT` | `/settings` | `admin` | partial settings | `200 { settings }` |

`GET /settings/public` returns only the subset safe for the member portal:

```json
{
  "payment": {
    "planName": "Spotify Premium Family",
    "currency": "EUR",
    "iban": "IT00X0000000000000000000000",
    "accountHolder": "Example Name",
    "bankEnabled": true,
    "cashEnabled": true,
    "paymentInstructions": "Use your name as the payment reference."
  }
}
```

`PUT /settings` is a partial update. Allowed fields and validation:

| Field | Type | Notes |
| --- | --- | --- |
| `planName` | string | 1–80 characters |
| `monthlyCostCents` | integer | 0–1,000,000 |
| `currency` | string | exactly 3 characters |
| `billingDay` | integer | 1–28 |
| `dueDay` | integer | 1–28 |
| `debtLeadDays` | integer | 0–28; days before `dueDay` when a quota starts counting as debt |
| `reminderBeforeDays` | integer[] | values 0–90, max 10 entries |
| `reminderAfterDays` | integer[] | values 0–90, max 10 entries |
| `emailFrom` | string (email) | must be a verified sender at the provider |
| `emailReplyTo` | string \| null | email or `null` |
| `iban` | string \| null | max 34 characters |
| `accountHolder` | string \| null | max 120 characters |
| `bankEnabled` | boolean | show bank details |
| `cashEnabled` | boolean | allow cash payments |
| `paymentInstructions` | string \| null | max 2000 characters |
| `locale` | `"it"` \| `"en"` | current UI locale |
| `timezone` | string | max 60 characters, e.g. `Europe/Rome` |
| `registrationOpen` | boolean | open or close public self-registration |

`reminderBeforeDays` and `reminderAfterDays` are arrays in the API and comma-separated strings in the database.

### Settings object

```json
{
  "settings": {
    "id": 1,
    "planName": "Spotify Premium Family",
    "monthlyCostCents": 2099,
    "currency": "EUR",
    "billingDay": 1,
    "dueDay": 18,
    "debtLeadDays": 3,
    "reminderBeforeDays": [3],
    "reminderAfterDays": [3, 7],
    "emailFrom": "spotify@example.com",
    "emailReplyTo": "admin@example.com",
    "iban": "IT00X0000000000000000000000",
    "accountHolder": "Example Name",
    "bankEnabled": true,
    "cashEnabled": true,
    "paymentInstructions": null,
    "locale": "it",
    "timezone": "Europe/Rome",
    "registrationOpen": false,
    "updatedAt": "2026-12-01T10:00:00.000Z"
  }
}
```

---

## Periods

Admin-only. A period is one month of the plan.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| `GET` | `/periods` | – | `200 { periods: Period[] }` |
| `POST` | `/periods` | `{ year, month }` | `201 { period }` |
| `GET` | `/periods/:id` | – | `200 { period: PeriodDetail }` |
| `PATCH` | `/periods/:id` | `{ notes?, dueDate? }` | `200 { period }` |
| `POST` | `/periods/:id/generate` | – | `200 { period: PeriodDetail }` |
| `POST` | `/periods/:id/close` | – | `200 { period }` |
| `DELETE` | `/periods/:id` | – | `204` (only when no charge has payment allocations) |

Details:

- `year` is 2000–2100, `month` is 1–12. Creating a duplicate month returns `409`.
- Charges are split equally across every `ACTIVE` member, whatever the period month: the admin chooses which month to bill, so a November period created in December is populated with the current family. The remainder (at most one cent per member) goes to the earliest members by `joinedAt ASC, id ASC`.
- The default due date is `dueDay` of the period month at 12:00 local time, clamped to the last day of the month.
- `PATCH` accepts an optional `notes` string and an ISO `dueDate`.
- `generate` is safe to re-run: it adds missing members, re-prices **every** charge of the period (paid ones included) so the quotas keep adding up to the plan cost, and adjusts the covering payments when a paid quota shrinks (no credit is left behind). Unpaid charges of members who left are deleted; paid ones are waived. The same re-split runs automatically on the current open period after every membership change (registration, invite acceptance, suspension, reactivation, join-date edit).
- `close` sets status `CLOSED`. It does not block later edits.
- `DELETE` returns `409` when any payment allocation exists for a charge in the period. Otherwise charges are removed by cascade.
- `GET /periods` returns newest first.

### Period object

```json
{
  "id": "clx...",
  "year": 2026,
  "month": 12,
  "label": "Dicembre 2026",
  "totalCostCents": 2099,
  "dueDate": "2026-12-18T11:00:00.000Z",
  "status": "OPEN",
  "notes": null,
  "createdAt": "2026-12-01T00:00:00.000Z",
  "chargeCount": 5,
  "paidCount": 3,
  "pendingCount": 2,
  "collectedCents": 1259,
  "expectedCents": 2099
}
```

`PeriodDetail` is a `Period` plus `charges: Charge[]`, where each charge includes its `user`.

---

## Charges

Admin-only. A charge links one member to one period.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| `GET` | `/charges` | `?periodId=&userId=&status=` | `200 { charges: Charge[] }` |
| `PATCH` | `/charges/:id` | `{ amountCents?, waived? }` | `200 { charge }` |
| `POST` | `/charges/:id/remind` | – | `200 { sent }` |

Details:

- `GET` returns all matching charges, newest due date first, with `user` and `period` embedded.
- `PATCH` cannot set `amountCents` below the amount already paid (`400`).
- Changing the amount recomputes the status: `PENDING`, `PARTIAL`, `PAID` or `WAIVED`.
- `remind` sends a **manual** reminder immediately. Manual reminders are not deduplicated by day; `sent` is `false` when SMTP is unavailable.

### Charge object

```json
{
  "id": "clx...",
  "periodId": "clx...",
  "userId": "clx...",
  "amountCents": 420,
  "paidCents": 200,
  "dueDate": "2026-12-18T11:00:00.000Z",
  "status": "PARTIAL",
  "waived": false,
  "lastReminderAt": "2026-12-15T07:00:00.000Z",
  "reminderCount": 1,
  "createdAt": "2026-12-01T00:00:00.000Z",
  "user": { "id": "clx...", "name": "Member Name", "email": "member@example.com" },
  "period": {
    "id": "clx...",
    "label": "Dicembre 2026",
    "year": 2026,
    "month": 12,
    "dueDate": "2026-12-18T11:00:00.000Z"
  }
}
```

Statuses: `PENDING` (nothing paid), `PARTIAL` (some paid), `PAID`, `WAIVED`.

---

## Payments

Admin-only. Recording a payment allocates it **FIFO** to the member's oldest unpaid charges, unless an explicit `periodId` is given: that quota is paid first and only the leftover goes FIFO.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| `GET` | `/payments` | `?userId=&from=&to=&method=&page=&pageSize=` | `200 Paginated<Payment>` |
| `POST` | `/payments` | `{ userId, amountCents, paidAt, method, reference?, notes?, periodId? }` | `201 { payment, unallocatedCents }` |
| `DELETE` | `/payments/:id` | – | `204` |
| `GET` | `/payments/export.csv` | same filters as list | `text/csv` |

Details:

- `method` is `BANK`, `CASH` or `OTHER`.
- `from` / `to` are inclusive dates interpreted in the app timezone.
- `GET` is paginated and sorted by `paidAt` descending.
- `POST` requires `amountCents > 0`. It allocates to charges with status `PENDING` or `PARTIAL`, `waived = false`, ordered by billing period (`year ASC, month ASC`) and then `dueDate ASC, createdAt ASC` — a past month created later is still paid first. Any excess over the current debt is returned as `unallocatedCents`; the payment is accepted and the excess is not attached to a charge.
- `periodId` (optional) selects the quota to pay first. The quota of that period is settled before the FIFO pass; if it is already paid or the amount exceeds it, the rest follows the normal FIFO order. A period without a quota for the member returns `400` and nothing is saved.
- A successful payment sends a best-effort confirmation email.
- `DELETE` reverses all allocations and recomputes the affected charges.
- `export.csv` ignores pagination and returns every matching row.

### Payment object

```json
{
  "id": "clx...",
  "userId": "clx...",
  "user": { "id": "clx...", "name": "Member Name", "email": "member@example.com" },
  "amountCents": 420,
  "paidAt": "2026-12-10T00:00:00.000Z",
  "method": "BANK",
  "reference": "December share",
  "notes": null,
  "recordedBy": { "id": "clx...", "name": "Admin" },
  "createdAt": "2026-12-10T09:00:00.000Z",
  "allocations": [
    {
      "id": "clx...",
      "paymentId": "clx...",
      "chargeId": "clx...",
      "amountCents": 420,
      "charge": {
        "id": "clx...",
        "periodId": "clx...",
        "period": { "id": "clx...", "label": "Dicembre 2026" }
      }
    }
  ]
}
```

### Example — record a payment

```http
POST /api/payments
Content-Type: application/json

{
  "userId": "clx...",
  "amountCents": 420,
  "paidAt": "2026-12-10",
  "method": "BANK",
  "reference": "December share"
}
```

```json
{
  "payment": { "id": "clx...", "amountCents": 420, "...": "..." },
  "unallocatedCents": 0
}
```

### CSV export

```http
GET /api/payments/export.csv?from=2026-01-01&to=2026-12-31&method=BANK
```

- `Content-Type: text/csv; charset=utf-8`
- `Content-Disposition: attachment; filename="pagamenti.csv"`
- Semicolon (`;`) separator, CRLF line endings.
- Header: `Data;Membro;Email;Importo;Metodo;Riferimento;Note;Quote`.
- Amounts are formatted for display (e.g. `4,20`), not raw cents.

---

## Reports

A report is a payment a member says they made; an admin approves or rejects it.

| Method | Path | Auth | Body / query | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/reports` | `admin` | `?status=` | `200 { reports: Report[] }` |
| `POST` | `/reports/:id/approve` | `admin` | `{ amountCents?, paidAt?, method?, notes? }` | `200 { payment }` |
| `POST` | `/reports/:id/reject` | `admin` | `{ adminNote? }` | `200 { report }` |
| `POST` | `/me/reports` | `active` | `{ amountCents, paidAt, method, chargeId?, note? }` | `201 { report }` |

Details:

- `GET /reports` returns all reports (newest first) or filters by `PENDING`, `APPROVED` or `REJECTED`. It is not paginated.
- Approving creates a real payment with FIFO allocation and marks the report `APPROVED`. It accepts corrections for amount, date, method and notes.
- A report can only be reviewed once. A second attempt returns `409`.
- Rejecting marks it `REJECTED`, stores the optional `adminNote`, and sends a rejection email.
- Members can report at most **5 payments per day** (`429` beyond that).
- `chargeId` is optional, but when present it must belong to the authenticated member.

### Report object

```json
{
  "id": "clx...",
  "userId": "clx...",
  "user": { "id": "clx...", "name": "Member Name", "email": "member@example.com" },
  "chargeId": "clx...",
  "charge": {
    "id": "clx...",
    "period": { "id": "clx...", "label": "Dicembre 2026" }
  },
  "amountCents": 420,
  "paidAt": "2026-12-10T00:00:00.000Z",
  "method": "BANK",
  "note": "Paid by bank transfer",
  "status": "PENDING",
  "adminNote": null,
  "reviewedAt": null,
  "createdAt": "2026-12-10T09:00:00.000Z"
}
```

### Example — member reports a payment

```http
POST /api/me/reports
Content-Type: application/json

{
  "amountCents": 420,
  "paidAt": "2026-12-10",
  "method": "BANK",
  "chargeId": "clx...",
  "note": "December share"
}
```

### Example — approve with a correction

```http
POST /api/reports/clx.../approve
Content-Type: application/json

{ "amountCents": 420, "paidAt": "2026-12-11", "method": "BANK", "notes": "Verified" }
```

```json
{ "payment": { "id": "clx...", "amountCents": 420, "...": "..." } }
```

---

## Member portal

These endpoints always operate on the authenticated user's own data.

| Method | Path | Auth | Success |
| --- | --- | --- | --- |
| `GET` | `/me/summary` | `user` | `200 MeSummary` |
| `GET` | `/me/charges` | `user` | `200 { charges: Charge[] }` |
| `GET` | `/me/payments` | `user` | `200 { payments: Payment[] }` |
| `POST` | `/me/reports` | `active` | `201 { report }` (see Reports) |

`GET /me/summary` returns:

```json
{
  "user": {
    "id": "clx...",
    "email": "member@example.com",
    "name": "Member Name",
    "role": "MEMBER",
    "status": "ACTIVE",
    "spotifyName": "spotify-user",
    "joinedAt": "2026-01-15T00:00:00.000Z",
    "createdAt": "2026-01-10T00:00:00.000Z"
  },
  "balanceCents": 2099,
  "outstandingCents": 2099,
  "totalChargedCents": 12594,
  "totalPaidCents": 10495,
  "nextDueDate": "2026-12-18T11:00:00.000Z",
  "charges": [],
  "payments": [],
  "reports": [],
  "payment": {
    "planName": "Spotify Premium Family",
    "currency": "EUR",
    "iban": "IT00X0000000000000000000000",
    "accountHolder": "Example Name",
    "bankEnabled": true,
    "cashEnabled": true,
    "paymentInstructions": null
  }
}
```

Limits inside the summary: up to 36 charges, 50 payments and 20 reports. `GET /me/charges` and `GET /me/payments` return the full history for the member.

---

## Dashboard

### `GET /dashboard`

Auth: `admin`.

Returns exactly the `DashboardData` shape used by the web app:

```json
{
  "totals": {
    "collectedThisMonthCents": 1259,
    "expectedThisMonthCents": 2099,
    "outstandingCents": 840,
    "activeMembers": 5,
    "overdueMembers": 1,
    "pendingReports": 2
  },
  "currentPeriod": { "...": "Period or null" },
  "monthly": [
    {
      "year": 2026,
      "month": 12,
      "label": "Dicembre 2026",
      "expectedCents": 2099,
      "collectedCents": 1259
    }
  ],
  "upcoming": [],
  "recentPayments": [],
  "topDebtors": [
    {
      "id": "clx...",
      "name": "Member Name",
      "email": "member@example.com",
      "balanceCents": 420
    }
  ]
}
```

Details:

- `monthly` covers the last 12 months, oldest first.
- `upcoming` is up to 5 unpaid/partial non-waived charges, earliest due first.
- `recentPayments` is the 5 most recent payments.
- `topDebtors` is up to 5 members with a positive balance.
- `expectedThisMonthCents` is the current period's total cost, or `0` if no period exists.

---

## Mail

Admin-only.

| Method | Path | Body / query | Success |
| --- | --- | --- | --- |
| `GET` | `/mail/log` | `?type=&status=&userId=&page=&pageSize=` | `200 Paginated<EmailLogEntry>` |
| `POST` | `/mail/test` | `{ to? }` | `200 { sent, error? }` |

Details:

- `type`: `INVITE`, `PASSWORD_RESET`, `REMINDER`, `PAYMENT_CONFIRMED`, `PAYMENT_REJECTED`, `RECEIPT`, `TEST`.
- `status`: `QUEUED`, `SENT`, `FAILED`.
- Without `to`, the test email is sent to the authenticated admin.
- The test endpoint never throws for SMTP failures; it returns `{ "sent": false, "error": "..." }`.

### Email log entry

```json
{
  "id": "clx...",
  "userId": "clx...",
  "user": { "id": "clx...", "name": "Member Name", "email": "member@example.com" },
  "to": "member@example.com",
  "type": "REMINDER",
  "subject": "Promemoria pagamento Dicembre 2026",
  "status": "SENT",
  "error": null,
  "meta": "{\"kind\":\"before\",\"periodLabel\":\"Dicembre 2026\"}",
  "sentAt": "2026-12-15T07:00:00.000Z",
  "createdAt": "2026-12-15T07:00:00.000Z"
}
```

Reminder deduplication uses the unique key `reminder:<chargeId>:<kind>:<yyyy-mm-dd>`, so the same reminder is never sent twice for the same charge and day. Manual reminders do not use this key.

---

## Business rules and data conventions

These rules apply across the API:

- **Split:** monthly charge = equal split of `settings.monthlyCostCents`; the leftover cents go one per member to the earliest members.
- **FIFO allocation:** payments apply to the oldest unpaid charges first (`PENDING` or `PARTIAL`, not waived), ordered by `dueDate ASC, createdAt ASC`.
- **Charge status:** `paidCents = 0` → `PENDING`; `0 < paidCents < amountCents` → `PARTIAL`; `paidCents >= amountCents` → `PAID`; waived → `WAIVED`.
- **Balance:** `sum(non-waived charge.amountCents) - sum(charge.paidCents)`. Positive means the member owes money.
- **Reminders:** the scheduler runs daily at 08:00 in `settings.timezone`. For each unpaid charge it sends `before` when today is `dueDate - N` for any configured `N`, `due` on the due date, and `after` when today is `dueDate + N`. Only a real send increments `reminderCount` and `lastReminderAt`.
- **Periods:** due date is `settings.dueDay` at 12:00 local time, clamped to the last day of the month. Labels use Italian month names (e.g. `Dicembre 2026`).
- **Dates:** API output is ISO 8601. Input accepts a full timestamp with offset or a `YYYY-MM-DD` date.
- **Money:** integer cents everywhere. The UI and CSV format them for display only.

For the canonical field definitions of `Member`, `Period`, `Charge`, `Payment`, `PaymentReport`, `Settings`, `DashboardData` and `MeSummary`, see `web/src/types.ts`.
