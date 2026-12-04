# End-to-end tests (optional)

These tests do not start a server or seed data. Point them at an already running
instance:

```bash
# from the repository root
E2E_BASE_URL=http://localhost:3000 npm run test:e2e
```

On PowerShell:

```powershell
$env:E2E_BASE_URL = "http://localhost:3000"
npm run test:e2e
```

Without `E2E_BASE_URL` every test is skipped, so `npm run test:e2e` succeeds even
when only the backend suite is being run in CI.

The authoritative automated suite is the server integration suite
(`npm test`, Vitest + Supertest) which uses a temporary SQLite database.
