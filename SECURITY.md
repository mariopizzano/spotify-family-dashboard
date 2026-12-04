# Security policy

## Supported versions

This project is a self-hosted application. Security fixes are applied to the latest **1.x** release on the `main` branch.

| Version | Supported |
| --- | --- |
| Latest 1.x | Yes |
| Older releases | No |

If you run a fork or a modified deployment, make sure you can reproduce the issue on the latest `main` before reporting it.

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it privately through one of these channels:

1. **GitHub Security Advisories** — open the repository's **Security** tab and choose **Report a vulnerability**. This creates a private advisory visible only to the maintainer.
2. **Email** — write to `security@example.com` with `Security report` in the subject. Replace this placeholder with the address published by the maintainer of your copy.

Include as much of the following as possible:

- a clear description of the issue and its impact;
- affected version or commit;
- steps to reproduce, including requests, payloads or a minimal proof of concept;
- the deployment context (Docker, reverse proxy, browser, Node version);
- any suggested fix or mitigation;
- whether you intend to disclose it publicly and on what timeline.

Do not include real member data, credentials, IBANs, session cookies or production database dumps. Use synthetic accounts and `example.com` addresses in proofs of concept.

## What to expect

This is a small, maintainer-run project without a formal SLA. Reports are handled on a best-effort basis:

- an initial acknowledgement when the report is received;
- an assessment of severity and reproducibility;
- a fix or mitigation on the latest supported version when the issue is confirmed;
- credit in the advisory or release notes if you want it.

Please allow reasonable time for a fix before public disclosure. Coordinated disclosure is appreciated.

## Scope

In scope:

- authentication and session handling;
- authorization between `ADMIN` and `MEMBER` roles;
- payment, charge and report integrity (for example, bypassing FIFO allocation or modifying another member's data);
- injection, XSS, CSRF and request-forgery issues;
- secret leakage in logs, emails, error responses or the repository;
- unsafe defaults in the Docker image, environment handling or deployment scripts;
- email flows that could leak data or be abused.

Out of scope, unless they lead to a concrete vulnerability:

- missing hardening that is documented as the operator's responsibility (HTTPS, firewall, backups);
- rate limits or email deliverability tuning;
- reports from automated scanners without a reproducible impact;
- attacks that require control of the server, the database file or the host;
- social engineering and physical access.

## Operator responsibilities

The application is designed to run behind HTTPS. The following are deployment responsibilities, documented in [`docs/DEPLOY.md`](docs/DEPLOY.md):

- use a strong, unique admin password and keep `.env` private (`chmod 600`);
- expose the app only through a TLS-terminating reverse proxy; do not publish port 3000 publicly;
- keep Node, Docker images and dependencies updated;
- protect the SQLite database and backups, including off-site copies;
- use a dedicated SMTP identity and restrict its permissions;
- restrict network access with a firewall and, if used, Tailscale ACLs.

The `Secure` session cookie is enabled when `NODE_ENV=production`, so production deployments must use HTTPS or users will not be able to log in.

## No secrets in issues

Issues, pull requests, screenshots and logs are public. Before posting:

- remove cookies, session tokens, password reset links and API keys;
- redact email addresses, IBANs, domains, server IPs and Tailscale IPs;
- replace real names and member data with fictional examples;
- never paste a production database or a full `.env` file.

If a secret was exposed, rotate it immediately (admin password, SMTP credentials, SES keys, reverse-proxy credentials) and mention the rotation in the report without repeating the secret.
