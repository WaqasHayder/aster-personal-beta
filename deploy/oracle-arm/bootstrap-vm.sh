#!/usr/bin/env bash
# Aster AI — Oracle Cloud Always Free ARM64 (Ubuntu 22.04/24.04) VM Bootstrap
# Installs Docker Engine, Docker Compose plugin, Caddy (automatic Let's Encrypt TLS),
# and configures host firewall rules (SSH 22, HTTP 80, HTTPS 443).
set -euo pipefail

if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "Warning: Expected ARM64 (aarch64) VM, detected $(uname -m). Continuing..."
fi

echo "[1/4] Updating system packages..."
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg lsb-release debian-keyring debian-archive-keyring apt-transport-https

echo "[2/4] Installing Docker Engine + Compose plugin (ARM64)..."
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "[3/4] Installing Caddy (automatic HTTPS for aster.alnooralabyathdeliveryservices.com)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y caddy
fi

echo "[4/4] Opening host firewall ports 80 & 443 (preserving SSH 22)..."
# Oracle Ubuntu images ship with iptables rules that block 80/443 by default
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
if command -v netfilter-persistent >/dev/null 2>&1; then
  sudo netfilter-persistent save
fi

sudo mkdir -p /opt/aster-ai /var/backups/aster-ai
sudo chown -R "$USER:$USER" /opt/aster-ai

echo ""
echo "Bootstrap complete. Log out and back in (or run 'newgrp docker') before running docker compose."
