#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> Pulling latest changes..."
git pull --ff-only

echo "==> Updating Python dependencies..."
.venv/bin/pip install -r backend/requirements.txt -q

echo "==> Rebuilding frontend..."
npm --prefix frontend install --silent
npm --prefix frontend run build

if command -v systemctl >/dev/null 2>&1 && systemctl is-enabled velocoach.service >/dev/null 2>&1; then
  systemctl restart velocoach.service
  echo "==> Restarted velocoach.service"
else
  echo "==> Update complete. Restart uvicorn to apply changes."
fi
