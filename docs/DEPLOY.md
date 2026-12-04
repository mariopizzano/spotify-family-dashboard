# Deployment guide

This guide describes a generic, reproducible deployment:

- a Debian 13 LXC container on Proxmox VE,
- Docker Engine + Docker Compose,
- Tailscale for private connectivity,
- Nginx Proxy Manager (NPM) for TLS termination and a public hostname,
- the application from this repository, running as a single container.

All examples use placeholders: `spotify.example.com`, `admin@example.com`, `100.x.y.z` and `IT00X0000000000000000000000`. Replace them with your own values and never commit real credentials.

## 1. Prerequisites

- Proxmox VE host with an up-to-date Debian 13 LXC template.
- A Tailscale account and tailnet.
- A DNS provider where you can create an `A`/`AAAA` record (Cloudflare is optional).
- A machine in the same tailnet that can run Nginx Proxy Manager (a small VPS is typical).
- An SMTP provider or AWS SES account with a verified sender.
- SSH access to the Proxmox host as `root`.

Ports used:

| Port | Where | Purpose |
| --- | --- | --- |
| 80 | Reverse proxy | ACME HTTP challenge + HTTP→HTTPS redirect |
| 443 | Reverse proxy | Public HTTPS |
| 3000 | LXC (private) | Application, reachable by the proxy over Tailscale |

## 2. Create the LXC container

The script `deploy/create-lxc.sh` creates an unprivileged Debian 13 container, installs Docker and Tailscale, and prepares `/opt/spotify-dash/data`. Run it as root on the Proxmox host:

```bash
VMID=131 CT_HOSTNAME=spotify-dash ./deploy/create-lxc.sh
```

Useful overrides: `CORES`, `MEMORY`, `DISK`, `BRIDGE`, `ROOTFS_STORAGE`, `TEMPLATE_STORAGE`, `TEMPLATE_PATTERN`.

When it finishes it prints the container IP. Then join the tailnet:

```bash
pct exec 131 -- tailscale up
```

Open the printed URL in a browser, authenticate the node, and note its Tailscale IP (for example `100.x.y.z`). This is the address the reverse proxy will forward to.

Verify Docker and Tailscale inside the container:

```bash
pct exec 131 -- docker --version
pct exec 131 -- docker compose version
pct exec 131 -- tailscale status
```

### Tailscale TUN device in an unprivileged LXC

Tailscale needs `/dev/net/tun`. If `tailscale up` fails or `tailscale status` reports no TUN device, allow it on the Proxmox host. The creation script already sets `features: nesting=1,keyctl=1`, so add only these lines to `/etc/pve/lxc/131.conf`:

```ini
lxc.cgroup2.devices.allow: c 10:200 rwm
lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file
```

Restart the container and try again:

```bash
pct restart 131
pct exec 131 -- ls -l /dev/net/tun
pct exec 131 -- tailscale up
```

## 3. Configure the application

The deployment archive intentionally excludes `.env`. Create it once on the container by copying the example from your local checkout:

```bash
pct exec 131 -- mkdir -p /opt/spotify-dash
scp .env.example pve:/tmp/spotify-dash.env.example
ssh pve "pct push 131 /tmp/spotify-dash.env.example /opt/spotify-dash/.env && pct exec 131 -- chmod 600 /opt/spotify-dash/.env"
```

If the repository is already present on the container (for example after a first deploy or a manual clone), you can instead run `cp /opt/spotify-dash/.env.example /opt/spotify-dash/.env` inside the container.

Edit `/opt/spotify-dash/.env` (for example with `pct exec 131 -- nano /opt/spotify-dash/.env`) and set at least:

```dotenv
NODE_ENV=production
PORT=3000
APP_URL=https://spotify.example.com
ADMIN_EMAIL=admin@example.com
ADMIN_NAME=Admin
ADMIN_PASSWORD=replace-with-a-long-unique-password

SMTP_HOST=email-smtp.eu-central-1.amazonaws.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=replace-me
SMTP_PASS=replace-me
MAIL_FROM=spotify@example.com
MAIL_REPLY_TO=admin@example.com

PAYMENT_IBAN=IT00X0000000000000000000000
PAYMENT_HOLDER=Example Name
TZ=Europe/Rome
BACKUP_KEEP=14
```

Notes:

- `APP_URL` must exactly match the public HTTPS URL; it is used in email links and the Origin check.
- Docker Compose overrides `DATABASE_URL` to `file:/app/data/app.db` and `BACKUP_DIR` to `/app/data/backups`. Keep the SQLite file inside the mounted `data` volume.
- `MAIL_FROM` must belong to a domain verified in SES. While SES is in the sandbox, only verified recipients can receive mail.
- Use a password manager; do not reuse the admin password elsewhere.

## 4. Deploy the code

From the repository root on your workstation (Git Bash/WSL on Windows works), with SSH access to the Proxmox host configured as `pve`:

```bash
./deploy/deploy.sh
```

The script:

1. creates a tarball excluding `node_modules`, build output, `.env`, `data`, `.git` and test artifacts;
2. copies it to the Proxmox host and pushes it into the container;
3. extracts it to `/opt/spotify-dash`;
4. checks that `.env` exists, sets `chmod 600`, creates `data` and fixes ownership to `1000:1000`;
5. runs `docker compose up -d --build`;
6. waits briefly and calls `http://127.0.0.1:3000/api/health`.

Use `./deploy/deploy.sh --no-build` to restart the existing image without rebuilding.

### Manual alternative

If you prefer not to use the script, copy the repository into `/opt/spotify-dash` (rsync, `pct push`, or a git clone), then:

```bash
cd /opt/spotify-dash
test -f .env
chmod 600 .env
mkdir -p data
chown -R 1000:1000 data
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3000/api/health
```

### What happens on first start

The container command is:

```text
db:deploy → db:seed → start
```

- `db:deploy` applies committed Prisma migrations.
- `db:seed` creates the initial admin only if `ADMIN_EMAIL` does not exist yet and initializes the singleton settings row. It is safe to run on every boot.
- `start` launches the Node server, which serves the built React SPA and the API on port 3000 and starts the in-process scheduler.

If `ADMIN_PASSWORD` is empty, the seed generates a random password and prints it to the container logs:

```bash
docker compose logs app | grep "generated password"
```

Change it after the first login from **Settings → change password**. The seed never overwrites an existing admin, so editing `ADMIN_PASSWORD` in `.env` later does not rotate the password.

## 5. Reverse proxy and TLS

You need a public hostname such as `spotify.example.com` pointing at the reverse proxy, and the proxy must reach the container over Tailscale at `100.x.y.z:3000`.

### DNS

Create an `A` (and optionally `AAAA`) record for `spotify.example.com` pointing to the reverse proxy's public IP. If you use Cloudflare, decide whether the record is proxied (orange cloud) or DNS-only (grey cloud). See the ACME note below.

### Option A — Nginx Proxy Manager UI

1. Add the LXC's Tailscale IP as a known host if needed.
2. **Hosts → Proxy Hosts → Add Proxy Host**.
3. Details:
   - Domain Names: `spotify.example.com`
   - Scheme: `http`
   - Forward Hostname/IP: `100.x.y.z`
   - Forward Port: `3000`
   - Enable **Block Common Exploits**
   - Enable **Websockets Support**
4. SSL tab:
   - Request a new Let's Encrypt certificate.
   - Enable **Force SSL** and **HTTP/2 Support**.
   - Agree to the terms and save.
5. Open `https://spotify.example.com` and confirm the app loads.

### Option B — included helper script

`deploy/npm-proxy.mjs` creates or updates the proxy host and requests a Let's Encrypt certificate through the NPM internal API. It must run **inside the NPM container**, where `/data/keys.json` and the `jsonwebtoken` dependency are available:

```bash
docker exec -i \
  -e DOMAIN=spotify.example.com \
  -e FORWARD_HOST=100.x.y.z \
  -e FORWARD_PORT=3000 \
  -e ADMIN_EMAIL=admin@example.com \
  root-app-1 node --input-type=module < deploy/npm-proxy.mjs
```

Replace `root-app-1` with the actual NPM container name. The script signs a short-lived admin token with the instance key, so it does not need the NPM password and does not modify any account. It uses the **HTTP challenge** and enables force SSL. If a certificate already exists, it reuses it.

### Let's Encrypt behind Cloudflare

HTTP-01 validation needs port 80 to reach the proxy directly.

- If the DNS record is **proxied** by Cloudflare, HTTP-01 usually fails or validates the Cloudflare edge instead of your origin.
- Easiest approach: set the record to **DNS-only** while issuing the certificate, run the NPM request (or the script), then optionally re-enable the proxy.
- Alternatively, issue the certificate in NPM with a **DNS challenge** (Cloudflare API token) instead of HTTP-01. The bundled script only implements HTTP-01.
- If you keep Cloudflare proxied, set the Cloudflare SSL/TLS mode to **Full (strict)** so traffic to the origin is still encrypted and validated.

### After TLS works

- Set `APP_URL=https://spotify.example.com` in `.env` and restart the app if you changed it.
- Confirm that `POST` requests work (login, saving settings). A wrong `APP_URL` can cause `403 BAD_ORIGIN` from the Origin guard.
- Keep port 3000 private. If the LXC has a LAN or public interface, restrict it with the Proxmox firewall or bind the published port to the Tailscale interface instead of `0.0.0.0`.

## 6. Updates

From the repository root:

```bash
./deploy/deploy.sh
```

This rebuilds the image and restarts the container. Migrations run automatically on start. The SQLite database and backups live in the bind-mounted `data` directory and survive rebuilds.

Recommended update routine:

1. Take a manual backup:

   ```bash
   pct exec 131 -- bash -lc 'cd /opt/spotify-dash && docker compose exec -T app npm --workspace server run backup'
   ```

2. Run `./deploy/deploy.sh`.
3. Check `docker compose ps` and the health endpoint.
4. Review `docker compose logs --tail=100 app`.

There is no automatic rollback. To roll back, check out the previous revision and run `./deploy/deploy.sh` again. If a migration is not backward compatible, restore the matching database backup as described in section 7.

Manual update alternative: create a tarball (excluding `.env`, `data`, `node_modules` and build output), copy it with `scp` to the Proxmox host, `pct push` it into the container, extract it into `/opt/spotify-dash`, then run `docker compose up -d --build` there. The existing `.env` and `data` directory are preserved.

## 7. Backups and restore

Backups are gzip-compressed SQLite snapshots created with `VACUUM INTO`:

- directory: `/app/data/backups` in the container, `./data/backups` on the host;
- schedule: daily at **03:00** in the configured timezone;
- retention: the newest `BACKUP_KEEP` files (default 14).

Manual backup:

```bash
pct exec 131 -- bash -lc 'cd /opt/spotify-dash && docker compose exec -T app npm --workspace server run backup'
```

List backups:

```bash
pct exec 131 -- ls -lh /opt/spotify-dash/data/backups
```

Restore:

```bash
# 1. Stop the app
pct exec 131 -- bash -lc 'cd /opt/spotify-dash && docker compose stop app'

# 2. Keep the current database, then restore a snapshot
pct exec 131 -- bash -lc '
  cd /opt/spotify-dash
  cp data/app.db data/app.db.before-restore
  gunzip -c data/backups/app-YYYY-MM-DDTHH-MM-SS-sssZ.db.gz > data/app.db
  chown 1000:1000 data/app.db data/app.db.before-restore
'

# 3. Start the app
pct exec 131 -- bash -lc 'cd /opt/spotify-dash && docker compose up -d'
```

Copy backups off the LXC regularly (Proxmox backup, restic, rclone, or a simple `scp`). A backup that only exists on the same disk is not a real backup.

## 8. Troubleshooting

### Prisma Client is missing or outdated in Docker

The Dockerfile generates the Prisma client explicitly before building:

```text
RUN npm --workspace server run db:generate
RUN npm run build
```

The server `prebuild` script also runs `prisma generate`. If you still see `@prisma/client did not initialize yet` after changing `schema.prisma`, rebuild without the Docker cache:

```bash
cd /opt/spotify-dash
docker compose build --no-cache
docker compose up -d
```

### SQLite permission errors

The container runs as the unprivileged `node` user (UID/GID `1000`). The host `data` directory must be writable by that UID:

```bash
pct exec 131 -- bash -lc 'cd /opt/spotify-dash && chown -R 1000:1000 data && chmod 755 data'
```

Symptoms include `SQLITE_CANTOPEN`, `attempt to write a readonly database`, or backups that fail to write.

### Tailscale does not start in the LXC

Check:

```bash
pct exec 131 -- systemctl status tailscaled --no-pager
pct exec 131 -- tailscale status
pct exec 131 -- ls -l /dev/net/tun
```

If `/dev/net/tun` is missing, apply the TUN configuration from section 2 and restart the container. If the node is up but the proxy cannot reach it, confirm both are in the same tailnet and that Tailscale ACLs allow traffic to port 3000.

### Let's Encrypt / Cloudflare

- HTTP-01 fails when the Cloudflare record is proxied: switch to DNS-only during issuance, or use a DNS challenge.
- Ensure port 80 is open on the proxy for the HTTP challenge and redirect.
- Check NPM logs (`docker logs <npm-container>`) for ACME errors.
- A stale `APP_URL` does not break TLS, but it does break email links and POST origin checks.

### SMTP errors

- Check the **Email** page and the email log for the exact `error` field.
- `SMTP non configurato` means `SMTP_HOST`, `SMTP_USER` or `SMTP_PASS` is missing.
- SES sandbox: verify recipient addresses or request production access.
- `MAIL_FROM` must be a verified identity. Changing it in Settings to an unverified address will fail.
- Port 587 normally needs `SMTP_SECURE=false` (STARTTLS); port 465 needs `SMTP_SECURE=true`.
- Use SES SMTP credentials, not IAM access keys.
- Send a test from Settings after any change.

### Timezone and schedule

- `TZ` controls the process timezone; `settings.timezone` (default `Europe/Rome`) controls period labels, due dates and the scheduler.
- Reminders run at **08:00** and backups at **03:00** in `settings.timezone`.
- Changing the container `TZ` requires a restart. Changing `settings.timezone` takes effect through the app settings.
- If reminders seem one hour off, check both values and the host clock (`timedatectl`).

### App container is unhealthy

```bash
cd /opt/spotify-dash
docker compose ps
docker compose logs --tail=200 app
curl -v http://127.0.0.1:3000/api/health
```

The health endpoint checks the database with a trivial query. A failing health check usually points to migrations, file permissions or a missing `.env`.

## 9. Security checklist

- [ ] `ADMIN_PASSWORD` is long, unique and stored in a password manager.
- [ ] `.env` is `chmod 600` and never committed.
- [ ] The app is only reachable over HTTPS; HTTP redirects to HTTPS.
- [ ] `APP_URL` is the final public URL.
- [ ] Port 3000 is not exposed to the public internet or an untrusted LAN.
- [ ] The Proxmox firewall and Tailscale ACLs restrict access.
- [ ] SES sending is out of the sandbox, and the sender domain is verified with SPF/DKIM.
- [ ] Backups are copied off the LXC and restore has been tested.
- [ ] Docker images and the host are updated regularly.
- [ ] No real IBAN, email addresses, tokens or credentials appear in screenshots, issues or logs.
- [ ] The reverse proxy blocks common exploits and forces SSL.
