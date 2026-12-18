# VeloCoach AI

Self-hosted, TrainerRoad + Garmin Training Readiness-inspired cycling performance & commute intelligence web app—designed for bike commuters who train outdoors (Garmin) and indoors (Zwift), powered by **Intervals.icu** and a local **`llama.cpp`** server.

## Highlights

- **100% Standalone Local Database:** All rides, Garmin health/wellness metrics, commute rules, and AI coaching logs live strictly in `./data/velocoach.db` (SQLite WAL mode)—zero Home Assistant dependency.
- **Commute vs. Strava Noise Shield:**
  - Keeps **Garmin → Intervals.icu** synced for all rides + daily health.
  - Turn off direct **Garmin → Strava** sync (keep Zwift → Strava enabled).
  - Deterministic GPS geofence classifier (`Home ↔ Work`) + extended-commute detour detector keeps daily commutes in your private training load while selectively uploading non-commute `.fit` files to Strava (with duplicate detection & safe Manual Review Mode by default).
- **Deterministic Sports Science + Local LLM Coach:**
  - Computes **CTL / ATL / TSB**, **Daily Readiness (0–100)** from HRV z-score / RHR / Sleep / Body Battery, **TrainerRoad-style Progression Levels (1.0–10.0)** across 6 zones, and **Commute Intensity Creep** alerts.
  - Routes AI coaching cleanly to your local `llama.cpp` server (`Qwen4-35B-A3B` for morning briefings, post-ride debriefs & chat; `Qwen4-35B-A3B-think` for deep 7-day block planning; `Qwen3.5-4B-Q4_K_M` for lightweight commute summaries) with serialized single-flight queueing and SQLite caching.
- **Structured Workouts:** Built-in library + AI Custom Workout builder with safety validator, `.zwo` export, and 1-click push to **Intervals.icu** (auto-syncs to Garmin Connect & Zwift).

## Quick Start (Native LXC — No Docker Required)

```bash
chmod +x scripts/setup.sh scripts/update.sh
./scripts/setup.sh
```

Then open `http://<your-lxc-ip>:8090`.

## Migrating to a Dedicated LXC Later

1. Clone this repository onto the new Ubuntu/Debian LXC.
2. Copy `./data/` and `.env` from the old host (`rsync -av ./data .env new-lxc:/opt/velocoach/`).
3. Run `./scripts/setup.sh` to recreate `.venv`, rebuild the frontend, and enable `velocoach.service`.

## Development & Tests

```bash
# Backend unit tests
.venv/bin/pytest -v backend/tests

# Frontend typecheck & production build
npm --prefix frontend run build

# Run dev server manually
.venv/bin/uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8090
```
