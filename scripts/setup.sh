#!/usr/bin/env bash
set -euo pipefail

# Native LXC installer for VeloCoach AI (no Docker required)
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> Setting up VeloCoach AI in $APP_DIR"

if ! python3 -m venv --help >/dev/null 2>&1; then
  echo "Installing python3-venv..."
  apt-get update -qq && apt-get install -y python3-venv
fi

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi

.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r backend/requirements.txt -q

echo "==> Building React frontend"
npm --prefix frontend install --silent
npm --prefix frontend run build

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "==> Created .env from .env.example (edit as needed)"
fi

mkdir -p data/fits data/garmin_tokens

if command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
  sed "s|__APP_DIR__|$APP_DIR|g" scripts/velocoach.service > /etc/systemd/system/velocoach.service
  systemctl daemon-reload
  systemctl enable velocoach.service
  systemctl restart velocoach.service
  echo "==> Installed and started systemd service: velocoach.service"
  systemctl --no-pager --lines=5 status velocoach.service || true
else
  echo "==> Run manually with:"
  echo "    $APP_DIR/.venv/bin/uvicorn app.main:app --app-dir $APP_DIR/backend --host 0.0.0.0 --port 8090"
fi
