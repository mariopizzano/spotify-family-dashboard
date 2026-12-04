#!/usr/bin/env bash
#
# Creates the "spotify-dash" LXC on the Proxmox host.
# Run it as root on the Proxmox host (or via: ssh pve 'bash -s' < deploy/create-lxc.sh).
#
#   VMID=131 CT_HOSTNAME=spotify-dash ./deploy/create-lxc.sh
#
set -euo pipefail

VMID="${VMID:-131}"
CT_HOSTNAME="${CT_HOSTNAME:-spotify-dash}"
CORES="${CORES:-1}"
MEMORY="${MEMORY:-1024}"
SWAP="${SWAP:-512}"
DISK="${DISK:-8}"
BRIDGE="${BRIDGE:-vmbr0}"
ROOTFS_STORAGE="${ROOTFS_STORAGE:-local-lvm}"
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-local}"
TEMPLATE_PATTERN="${TEMPLATE_PATTERN:-debian-13-standard}"
TAGS="${TAGS:-spotify,dashboard}"

log() { printf '==> %s\n' "$*"; }
die() { printf 'ERRORE: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "eseguire come root sull'host Proxmox"
[ -d /etc/pve ] || die "questo script va eseguito su un host Proxmox VE"

if pct status "$VMID" >/dev/null 2>&1; then
  die "la CT $VMID esiste già"
fi
if qm status "$VMID" >/dev/null 2>&1; then
  die "la VM $VMID esiste già"
fi

log "cerco il template $TEMPLATE_PATTERN su $TEMPLATE_STORAGE"
VOLID="$(pveam list "$TEMPLATE_STORAGE" | awk -v p="$TEMPLATE_PATTERN" '$1 ~ p {print $1; exit}')"
if [ -z "$VOLID" ]; then
  log "template assente: aggiorno l'elenco e lo scarico"
  pveam update >/dev/null
  FILE="$(pveam available --section system | awk -v p="$TEMPLATE_PATTERN" '$NF ~ p {print $NF; exit}')"
  [ -n "$FILE" ] || die "template $TEMPLATE_PATTERN non disponibile"
  pveam download "$TEMPLATE_STORAGE" "$FILE" >/dev/null
  VOLID="$(pveam list "$TEMPLATE_STORAGE" | awk -v p="$TEMPLATE_PATTERN" '$1 ~ p {print $1; exit}')"
fi
[ -n "$VOLID" ] || die "impossibile trovare il template $TEMPLATE_PATTERN"
log "template: $VOLID"

log "creo la CT $VMID: ${CORES} vCPU, ${MEMORY} MB RAM, ${DISK} GB disco, DHCP su $BRIDGE"
pct create "$VMID" "$VOLID" \
  --hostname "$CT_HOSTNAME" \
  --ostype debian \
  --unprivileged 1 \
  --features nesting=1,keyctl=1 \
  --cores "$CORES" \
  --memory "$MEMORY" \
  --swap "$SWAP" \
  --rootfs "${ROOTFS_STORAGE}:${DISK}" \
  --net0 "name=eth0,bridge=${BRIDGE},ip=dhcp,type=veth" \
  --nameserver "1.1.1.1 9.9.9.9" \
  --onboot 1 \
  --timezone Europe/Rome \
  --tags "$TAGS" \
  --description "Spotify Family Dashboard: quote, pagamenti e solleciti via email" \
  >/dev/null

log "avvio la CT e attendo il boot"
pct start "$VMID"
for _ in $(seq 1 30); do
  pct exec "$VMID" -- true >/dev/null 2>&1 && break
  sleep 2
done

log "attendo l'IP DHCP"
IP=""
for _ in $(seq 1 45); do
  IP="$(pct exec "$VMID" -- ip -4 -o addr show eth0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n1 || true)"
  [ -n "$IP" ] && break
  sleep 2
done
[ -n "$IP" ] || die "la CT non ha ottenuto un IP via DHCP"
log "IP assegnato: $IP"

log "installo Docker, Tailscale e i tool di base"
pct exec "$VMID" -- bash -s <<'INNER'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq
apt-get install -y -qq --no-install-recommends ca-certificates curl gnupg jq >/dev/null

# Docker Engine + Compose plugin
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq --no-install-recommends docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
systemctl enable --now docker >/dev/null

# Tailscale (the node must join the tailnet to be reachable by NPM on the VPS)
curl -fsSL https://tailscale.com/install.sh | sh >/dev/null
systemctl enable --now tailscaled >/dev/null

mkdir -p /opt/spotify-dash/data
docker --version
docker compose version
INNER

log "CT pronta. IP: $IP"
log "prossimo passo: tailscale up nella CT (ti verrà mostrato il link di accesso), poi ./deploy/deploy.sh"
