# AGENTS.md — VeloCoach AI

## Single-Place Development Rule

- **Edit, test, commit, and push ONLY on `dev` (`CT 110`, `/root/development/velocoach`).**
- **`CT 113` (`192.168.1.163`, `/opt/velocoach`) is a runtime deploy target only.** Never edit source files or create commits directly on CT 113.
- After pushing `main` from `dev`, deploy to CT 113 with:
  ```bash
  ssh proxmox "pct exec 113 -- /opt/velocoach/scripts/update.sh"
  ```
- Because `scripts/update.sh` uses `git pull --ff-only`, CT 113 must remain clean (no local commits or uncommitted edits).

## Persistent State & Safety

- Live data on CT 113 lives on the host bind mount `/srv/smarthome/velocoach` → `/data` (symlinked at `/opt/velocoach/data`): `velocoach.db`, `fits/`, `garmin_tokens/`.
- Never commit `data/`, `/data`, `.env`, `.fit` files, or API/Garmin/Strava tokens.

## Verification Before Pushing

```bash
.venv/bin/pytest -v backend/tests
npm --prefix frontend run build
```
