#!/usr/bin/env bash
# Deploys MyVault to the shared VPS (nginx terminates TLS, API runs in Docker).
#
# Usage: deploy/deploy-vps.sh [ssh-alias-or-user@host]
#   defaults to the `myvault-vps` ssh alias (see ~/.ssh/config)
#
# What it does:
#   1. builds the SPA locally (npm run build)
#   2. rsyncs the repository to /srv/myvault (keeps the remote .env and data)
#   3. rsyncs dist/ to /var/www/myvault (served by nginx)
#   4. rebuilds and restarts the API container
#   5. checks /health on the container
#
# One-time setup on the VPS (before the first run):
#   /srv/myvault/.env          -> TOKEN_PEPPER=... (+ APP_ORIGIN/SHARE_LINK_BASE)
#   /etc/nginx/sites-available/usad.duckdns.org  (from deploy/nginx/)
#   certbot --nginx -d usad.duckdns.org --redirect
set -euo pipefail

HOST="${1:-myvault-vps}"
REMOTE_DIR="/srv/myvault"
WEB_ROOT="/var/www/myvault"
COMPOSE_FILE="deploy/docker-compose.vps.yml"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

echo "==> building SPA"
npm run build

# Record which commit is live so a deployment can be traced back to the repo:
# https://usad.duckdns.org/version.json
COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
DIRTY=""
if ! git diff --quiet 2>/dev/null; then DIRTY="-dirty"; fi
printf '{"commit":"%s%s","builtAt":"%s"}\n' "$COMMIT" "$DIRTY" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > dist/version.json
echo "    build $(cat dist/version.json)"

echo "==> syncing sources to ${HOST}:${REMOTE_DIR}"
rsync -az --delete \
  --exclude node_modules --exclude dist --exclude dist-server \
  --exclude data --exclude .git --exclude .env --exclude '*.log' \
  ./ "${HOST}:${REMOTE_DIR}/"

echo "==> syncing SPA to ${HOST}:${WEB_ROOT}"
rsync -az --delete ./dist/ "${HOST}:${WEB_ROOT}/"

echo "==> rebuilding API container"
ssh "$HOST" "cd ${REMOTE_DIR} && docker compose --env-file .env -f ${COMPOSE_FILE} up -d --build"

echo "==> pruning build cache (keeps the VPS disk healthy)"
ssh "$HOST" "docker image prune -f >/dev/null && docker builder prune -f >/dev/null"

echo "==> checking container health"
ssh "$HOST" "curl -fsS http://127.0.0.1:8788/health"
echo
echo "Deployed. Public check: curl -fsS https://usad.duckdns.org/health"
