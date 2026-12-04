#!/usr/bin/env bash
#
# Deploys the app into the Proxmox LXC and restarts the container.
# Run from the repository root (Git Bash/WSL on Windows works).
#
#   ./deploy/deploy.sh              # build on the LXC and restart
#   ./deploy/deploy.sh --no-build   # reuse the existing image
#
# Requirements: ssh access to `pve`, the CT created by deploy/create-lxc.sh and
# /opt/spotify-dash/.env already present on the CT (chmod 600).
set -euo pipefail

VMID="${VMID:-131}"
PVE_HOST="${PVE_HOST:-pve}"
REMOTE_DIR="${REMOTE_DIR:-/opt/spotify-dash}"
TARBALL="/tmp/spotify-dash-deploy.tgz"

log() { printf '==> %s\n' "$*"; }
die() { printf 'ERRORE: %s\n' "$*" >&2; exit 1; }

NO_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --no-build) NO_BUILD=1 ;;
    *) die "opzione sconosciuta: $arg" ;;
  esac
done

[ -f package.json ] || die "eseguire dalla root del repository"
[ -f docker-compose.yml ] || die "docker-compose.yml mancante"

log "creo il pacchetto"
rm -f "$TARBALL"
tar -czf "$TARBALL" \
  --owner=0 --group=0 --numeric-owner \
  --exclude=node_modules \
  --exclude=web/dist \
  --exclude=server/dist \
  --exclude=server/data \
  --exclude=data \
  --exclude=.git \
  --exclude=.env \
  --exclude=coverage \
  --exclude=playwright-report \
  --exclude=test-results \
  --exclude=_deploy \
  .

log "carico il pacchetto sulla CT $VMID"
scp -q "$TARBALL" "$PVE_HOST:/tmp/spotify-dash-deploy.tgz"
ssh "$PVE_HOST" "pct push $VMID /tmp/spotify-dash-deploy.tgz /tmp/spotify-dash-deploy.tgz"
ssh "$PVE_HOST" "pct exec $VMID -- bash -c '
  set -euo pipefail
  mkdir -p $REMOTE_DIR
  tar -xzf /tmp/spotify-dash-deploy.tgz -C $REMOTE_DIR
  rm -f /tmp/spotify-dash-deploy.tgz
  cd $REMOTE_DIR
  test -f .env || { echo \"ERRORE: $REMOTE_DIR/.env mancante\" >&2; exit 1; }
  chmod 600 .env
  mkdir -p data
  chown -R 1000:1000 data
  docker compose up -d $([ \"$NO_BUILD\" = \"1\" ] && echo \"--no-build\" || echo \"--build\")
  docker compose ps
  sleep 3
  curl -fsS http://127.0.0.1:3000/api/health
  echo
'"

log "deploy completato"
