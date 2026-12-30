# VeloCoach AI

Self-hosted, TrainerRoad + Garmin Training Readiness-inspired cycling performance & commute intelligence web app—designed for bike commuters who train outdoors (Garmin) and indoors (Zwift), powered by **Intervals.icu** and a local **`llama.cpp`** server.

## Highlights

- **100% Standalone Local Database:** All rides, Garmin health/wellness metrics, commute rules, and AI coaching logs live in SQLite WAL mode (`velocoach.db`)—zero Home Assistant dependency.
- **Commute vs. Strava Noise Shield:**
  - Keeps **Garmin → Intervals.icu** synced for all rides + daily health.
  - Turn off direct **Garmin → Strava** sync (keep Zwift → Strava enabled).
  - Deterministic GPS geofence classifier (`Home ↔ Work`) + extended-commute detour detector keeps daily commutes in your private training load while selectively uploading non-commute `.fit` files to Strava (with duplicate detection & safe Manual Review Mode by default).
- **Deterministic Sports Science + Local LLM Coach:**
  - Computes **CTL / ATL / TSB**, **Daily Readiness (0–100)** from HRV z-score / RHR / Sleep / Body Battery, **TrainerRoad-style Progression Levels (1.0–10.0)** across 6 zones, and **Commute Intensity Creep** alerts.
  - Routes AI coaching cleanly to the local `llama.cpp` server (`Qwen4-35B-A3B` for morning briefings, post-ride debriefs & chat; `Qwen4-35B-A3B-think` for deep 7-day block planning; `Qwen3.5-4B-Q4_K_M` for lightweight commute summaries) with serialized single-flight queueing and SQLite caching.
- **Structured Workouts:** Built-in library + AI Custom Workout builder with safety validator, `.zwo` export, and 1-click push to **Intervals.icu** (auto-syncs to Garmin Connect & Zwift).

## Production Deployment (`CT 113` — `192.168.1.163:8090`)

VeloCoach runs natively (no Docker) on Proxmox `CT 113` (`velocoach`, `192.168.1.163`) via `velocoach.service`:

- **App checkout:** `/opt/velocoach` (deploy target only; do not edit code directly here).
- **Persistent data:** Host bind mount `/srv/smarthome/velocoach` → `/data` inside CT 113, symlinked at `/opt/velocoach/data` (`velocoach.db`, `fits/`, `garmin_tokens/`, mirrored `velocoach.service`).
- **Backups:** Nightly `vzdump` of CT 113 plus `velocoach.pxar` via `backup-media.sh` (includes an online `sqlite3 .backup` snapshot `velocoach.db.backup`).

First-time setup on a fresh LXC:

```bash
chmod +x scripts/setup.sh scripts/update.sh
./scripts/setup.sh
```

## Development & Deployment Workflow

**All development takes place in a single place: `dev` (`CT 110`, `/root/development/velocoach`).**
Never edit code or create commits directly on the runtime container (`CT 113`), so there is only ever one working branch and no stranded commits.

1. **Develop, test, commit, and push on `dev` (`CT 110`):**
   ```bash
   cd /root/development/velocoach
   .venv/bin/pytest -v backend/tests
   npm --prefix frontend run build
   git add -A && git commit -m "..." && git push origin main
   ```
2. **Deploy to `CT 113` (fast-forward pull + rebuild + restart):**
   ```bash
   ssh proxmox "pct exec 113 -- /opt/velocoach/scripts/update.sh"
   ```
   `scripts/update.sh` runs `git pull --ff-only`, updates Python/Node dependencies, rebuilds the frontend, and restarts `velocoach.service`.

## Local Dev Commands

```bash
# Backend unit tests
.venv/bin/pytest -v backend/tests

# Frontend typecheck & production build
npm --prefix frontend run build

# Run dev server manually
.venv/bin/uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8090
```
