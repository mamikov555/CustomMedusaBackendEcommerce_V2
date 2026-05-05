#!/usr/bin/env sh
set -e

if [ -z "${SSH_ALLOWED_CIDR:-}" ]; then
  echo "Set SSH_ALLOWED_CIDR first, for example: SSH_ALLOWED_CIDR=203.0.113.10/32 $0"
  exit 1
fi

ufw default deny incoming
ufw default allow outgoing
ufw allow from "$SSH_ALLOWED_CIDR" to any port 22 proto tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose
