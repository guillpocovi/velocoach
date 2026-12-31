from __future__ import annotations

import copy
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .config import DEFAULT_SETTINGS, get_db_path


SCHEMA_SQL = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    external_id TEXT,
    source TEXT NOT NULL,
    start_date_local TEXT NOT NULL,
    date_key TEXT NOT NULL,
    name TEXT NOT NULL,
    activity_type TEXT NOT NULL DEFAULT 'Ride',
    category TEXT NOT NULL DEFAULT 'training',
    category_auto TEXT NOT NULL DEFAULT 'training',
    category_override INTEGER NOT NULL DEFAULT 0,
    classification_reason TEXT NOT NULL DEFAULT '',
    classification_confidence REAL NOT NULL DEFAULT 0.5,
    trainer INTEGER NOT NULL DEFAULT 0,
    distance_m REAL NOT NULL DEFAULT 0,
    moving_time_s INTEGER NOT NULL DEFAULT 0,
    elapsed_time_s INTEGER NOT NULL DEFAULT 0,
    elevation_m REAL NOT NULL DEFAULT 0,
    avg_watts REAL,
    normalized_watts REAL,
    max_watts REAL,
    avg_hr REAL,
    max_hr REAL,
    tss REAL NOT NULL DEFAULT 0,
    intensity_factor REAL,
    efficiency_factor REAL,
    decoupling REAL,
    variability_index REAL,
    calories REAL,
    start_lat REAL,
    start_lng REAL,
    end_lat REAL,
    end_lng REAL,
    gear_name TEXT,
    power_zones_json TEXT,
    hr_zones_json TEXT,
    strava_status TEXT NOT NULL DEFAULT 'not_eligible',
    strava_activity_id TEXT,
    strava_error TEXT,
    ai_debrief_json TEXT,
    fit_cached_path TEXT,
    raw_json TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    synced_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(date_key DESC);
CREATE INDEX IF NOT EXISTS idx_activities_start ON activities(start_date_local DESC);
CREATE INDEX IF NOT EXISTS idx_activities_category ON activities(category);
CREATE INDEX IF NOT EXISTS idx_activities_strava ON activities(strava_status);

CREATE TABLE IF NOT EXISTS wellness (
    date_key TEXT PRIMARY KEY,
    source TEXT NOT NULL DEFAULT 'intervals',
    ctl REAL,
    atl REAL,
    tsb REAL,
    ramp_rate REAL,
    resting_hr REAL,
    hrv REAL,
    hrv_sdnn REAL,
    sleep_secs INTEGER,
    sleep_score REAL,
    body_battery REAL,
    stress REAL,
    readiness_garmin REAL,
    weight_kg REAL,
    steps INTEGER,
    active_kcal REAL,
    floors_ascended REAL,
    active_mins INTEGER,
    respiration_avg REAL,
    subjective_legs INTEGER,
    subjective_energy INTEGER,
    subjective_soreness INTEGER,
    notes TEXT,
    raw_json TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS planned_workouts (
    id TEXT PRIMARY KEY,
    date_key TEXT NOT NULL,
    title TEXT NOT NULL,
    zone_focus TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    target_tss REAL NOT NULL,
    intensity_factor REAL NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    intervals_text TEXT NOT NULL,
    segments_json TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'ai_coach',
    intervals_event_id TEXT,
    completed_activity_id TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_planned_date ON planned_workouts(date_key ASC);

CREATE TABLE IF NOT EXISTS ai_cache (
    cache_key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    model TEXT NOT NULL,
    content TEXT NOT NULL,
    reasoning_content TEXT,
    metadata_json TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    reasoning_content TEXT,
    model TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ftp_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_key TEXT NOT NULL,
    ftp_w INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ftp_history_date ON ftp_history(date_key ASC);

CREATE TABLE IF NOT EXISTS notification_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref_key TEXT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sent',
    error TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_ref ON notification_log(kind, ref_key);

CREATE TABLE IF NOT EXISTS health_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_key TEXT NOT NULL,
    category TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    time_of_day TEXT NOT NULL DEFAULT '',
    intensity INTEGER,
    source TEXT NOT NULL DEFAULT 'coach_chat',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_health_events_date ON health_events(date_key DESC);
CREATE INDEX IF NOT EXISTS idx_health_events_category ON health_events(category);

CREATE TABLE IF NOT EXISTS bedroom_climate (
    date_key TEXT PRIMARY KEY,
    temp_avg_c REAL,
    temp_min_c REAL,
    temp_max_c REAL,
    humidity_avg_pct REAL,
    pm25_avg REAL,
    source TEXT NOT NULL DEFAULT 'home_assistant',
    updated_at TEXT NOT NULL
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, db_path: Path | None = None):
        self.db_path = db_path or get_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_db()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=30)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_db(self) -> None:
        with self.connect() as conn:
            conn.executescript(SCHEMA_SQL)
            self._migrate_wellness_columns(conn)
            self._backfill_wellness_activity_stats(conn)
            # Ensure default settings sections exist
            ts = now_iso()
            for key, default_val in DEFAULT_SETTINGS.items():
                row = conn.execute(
                    "SELECT value_json FROM settings WHERE key = ?", (key,)
                ).fetchone()
                if row is None:
                    conn.execute(
                        "INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)",
                        (key, json.dumps(default_val), ts),
                    )

    @staticmethod
    def _migrate_wellness_columns(conn: sqlite3.Connection) -> None:
        """Idempotently add newer wellness columns to existing SQLite databases."""
        existing = {
            row["name"] for row in conn.execute("PRAGMA table_info(wellness)").fetchall()
        }
        additions = (
            ("steps", "INTEGER"),
            ("active_kcal", "REAL"),
            ("floors_ascended", "REAL"),
            ("active_mins", "INTEGER"),
            ("respiration_avg", "REAL"),
        )
        for col, col_type in additions:
            if col not in existing:
                conn.execute(f"ALTER TABLE wellness ADD COLUMN {col} {col_type}")

    @staticmethod
    def _backfill_wellness_activity_stats(conn: sqlite3.Connection) -> None:
        """Backfill steps / Garmin daily activity stats from stored wellness.raw_json where NULL."""
        rows = conn.execute(
            """
            SELECT date_key, raw_json, steps, active_kcal, floors_ascended, active_mins, respiration_avg
            FROM wellness
            WHERE raw_json IS NOT NULL
              AND (
                  steps IS NULL
                  OR active_kcal IS NULL
                  OR floors_ascended IS NULL
                  OR active_mins IS NULL
                  OR respiration_avg IS NULL
              )
            """
        ).fetchall()
        for r in rows:
            try:
                raw = json.loads(r["raw_json"])
            except Exception:
                continue
            if not isinstance(raw, dict):
                continue
            stats = raw.get("stats") if isinstance(raw.get("stats"), dict) else {}

            steps = r["steps"]
            if steps is None:
                val = stats.get("totalSteps") if stats.get("totalSteps") is not None else raw.get("steps")
                if val is not None:
                    try:
                        steps = int(round(float(val)))
                    except (TypeError, ValueError):
                        pass

            active_kcal = r["active_kcal"]
            if active_kcal is None and stats.get("activeKilocalories") is not None:
                try:
                    active_kcal = round(float(stats["activeKilocalories"]), 1)
                except (TypeError, ValueError):
                    pass

            floors = r["floors_ascended"]
            if floors is None and stats.get("floorsAscended") is not None:
                try:
                    floors = round(float(stats["floorsAscended"]), 1)
                except (TypeError, ValueError):
                    pass

            active_mins = r["active_mins"]
            if active_mins is None and (
                stats.get("activeSeconds") is not None or stats.get("highlyActiveSeconds") is not None
            ):
                try:
                    total_s = float(stats.get("activeSeconds") or 0) + float(stats.get("highlyActiveSeconds") or 0)
                    active_mins = int(round(total_s / 60.0))
                except (TypeError, ValueError):
                    pass

            resp = r["respiration_avg"]
            if resp is None:
                val = (
                    stats.get("avgWakingRespirationValue")
                    if stats.get("avgWakingRespirationValue") is not None
                    else raw.get("respiration")
                )
                if val is not None:
                    try:
                        resp = round(float(val), 1)
                    except (TypeError, ValueError):
                        pass

            if (
                steps != r["steps"]
                or active_kcal != r["active_kcal"]
                or floors != r["floors_ascended"]
                or active_mins != r["active_mins"]
                or resp != r["respiration_avg"]
            ):
                conn.execute(
                    """
                    UPDATE wellness
                    SET steps = ?, active_kcal = ?, floors_ascended = ?, active_mins = ?, respiration_avg = ?
                    WHERE date_key = ?
                    """,
                    (steps, active_kcal, floors, active_mins, resp, r["date_key"]),
                )

    def get_all_settings(self) -> dict[str, Any]:
        result = copy.deepcopy(DEFAULT_SETTINGS)
        with self.connect() as conn:
            rows = conn.execute("SELECT key, value_json FROM settings").fetchall()
            for row in rows:
                key = row["key"]
                val = json.loads(row["value_json"])
                if isinstance(result.get(key), dict) and isinstance(val, dict):
                    merged = copy.deepcopy(result[key])
                    merged.update(val)
                    result[key] = merged
                else:
                    result[key] = val
        return result

    def get_setting(self, key: str) -> Any:
        return self.get_all_settings().get(key)

    def update_setting(self, key: str, value: Any) -> Any:
        current = self.get_all_settings().get(key)
        if isinstance(current, dict) and isinstance(value, dict):
            merged = copy.deepcopy(current)
            merged.update(value)
            to_save = merged
        else:
            to_save = value
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO settings (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (key, json.dumps(to_save), now_iso()),
            )
        return to_save

    def upsert_activity(self, act: dict[str, Any]) -> None:
        cols = [
            "id", "external_id", "source", "start_date_local", "date_key", "name",
            "activity_type", "category", "category_auto", "category_override",
            "classification_reason", "classification_confidence", "trainer",
            "distance_m", "moving_time_s", "elapsed_time_s", "elevation_m",
            "avg_watts", "normalized_watts", "max_watts", "avg_hr", "max_hr",
            "tss", "intensity_factor", "efficiency_factor", "decoupling",
            "variability_index", "calories", "start_lat", "start_lng",
            "end_lat", "end_lng", "gear_name", "power_zones_json",
            "hr_zones_json", "strava_status", "strava_activity_id",
            "strava_error", "ai_debrief_json", "fit_cached_path", "raw_json",
            "is_demo", "synced_at",
        ]
        record = {c: act.get(c) for c in cols}
        record["synced_at"] = record["synced_at"] or now_iso()
        placeholders = ", ".join(["?"] * len(cols))
        col_list = ", ".join(cols)
        # Preserve manual category override, Strava upload state, and cached AI debrief on re-sync
        sql = f"""
        INSERT INTO activities ({col_list}) VALUES ({placeholders})
        ON CONFLICT(id) DO UPDATE SET
            external_id = excluded.external_id,
            source = excluded.source,
            start_date_local = excluded.start_date_local,
            date_key = excluded.date_key,
            name = excluded.name,
            activity_type = excluded.activity_type,
            category_auto = excluded.category_auto,
            category = CASE WHEN activities.category_override = 1 THEN activities.category ELSE excluded.category END,
            classification_reason = CASE WHEN activities.category_override = 1 THEN activities.classification_reason ELSE excluded.classification_reason END,
            classification_confidence = CASE WHEN activities.category_override = 1 THEN activities.classification_confidence ELSE excluded.classification_confidence END,
            trainer = excluded.trainer,
            distance_m = excluded.distance_m,
            moving_time_s = excluded.moving_time_s,
            elapsed_time_s = excluded.elapsed_time_s,
            elevation_m = excluded.elevation_m,
            avg_watts = excluded.avg_watts,
            normalized_watts = excluded.normalized_watts,
            max_watts = excluded.max_watts,
            avg_hr = excluded.avg_hr,
            max_hr = excluded.max_hr,
            tss = excluded.tss,
            intensity_factor = excluded.intensity_factor,
            efficiency_factor = excluded.efficiency_factor,
            decoupling = excluded.decoupling,
            variability_index = excluded.variability_index,
            calories = excluded.calories,
            start_lat = excluded.start_lat,
            start_lng = excluded.start_lng,
            end_lat = excluded.end_lat,
            end_lng = excluded.end_lng,
            gear_name = excluded.gear_name,
            power_zones_json = excluded.power_zones_json,
            hr_zones_json = excluded.hr_zones_json,
            strava_status = CASE
                WHEN activities.strava_status IN ('uploaded', 'skipped', 'already_on_strava') THEN activities.strava_status
                ELSE excluded.strava_status
            END,
            strava_activity_id = COALESCE(activities.strava_activity_id, excluded.strava_activity_id),
            ai_debrief_json = COALESCE(activities.ai_debrief_json, excluded.ai_debrief_json),
            fit_cached_path = COALESCE(activities.fit_cached_path, excluded.fit_cached_path),
            raw_json = excluded.raw_json,
            is_demo = excluded.is_demo,
            synced_at = excluded.synced_at
        """
        with self.connect() as conn:
            conn.execute(sql, [record[c] for c in cols])

    def list_activities(
        self,
        days: int = 90,
        category: str | None = None,
        limit: int = 300,
    ) -> list[dict[str, Any]]:
        clauses = []
        params: list[Any] = []
        if category and category != "all":
            clauses.append("category = ?")
            params.append(category)
        if days > 0:
            clauses.append("date_key >= date('now', ?)")
            params.append(f"-{days} days")
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM activities {where} ORDER BY start_date_local DESC LIMIT ?"
        params.append(limit)
        with self.connect() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [self._decode_activity(dict(r)) for r in rows]

    def get_activity(self, activity_id: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM activities WHERE id = ?", (activity_id,)
            ).fetchone()
            return self._decode_activity(dict(row)) if row else None

    def _decode_activity(self, d: dict[str, Any]) -> dict[str, Any]:
        for field, target in [
            ("power_zones_json", "power_zones"),
            ("hr_zones_json", "hr_zones"),
            ("ai_debrief_json", "ai_debrief"),
        ]:
            raw = d.get(field)
            d[target] = json.loads(raw) if raw else None
        d["trainer"] = bool(d.get("trainer"))
        d["category_override"] = bool(d.get("category_override"))
        d["is_demo"] = bool(d.get("is_demo"))
        return d

    def upsert_wellness(self, w: dict[str, Any]) -> None:
        cols = [
            "date_key", "source", "ctl", "atl", "tsb", "ramp_rate",
            "resting_hr", "hrv", "hrv_sdnn", "sleep_secs", "sleep_score",
            "body_battery", "stress", "readiness_garmin", "weight_kg",
            "steps", "active_kcal", "floors_ascended", "active_mins", "respiration_avg",
            "subjective_legs", "subjective_energy", "subjective_soreness",
            "notes", "raw_json", "is_demo", "updated_at",
        ]
        record = {c: w.get(c) for c in cols}
        record["updated_at"] = record["updated_at"] or now_iso()
        placeholders = ", ".join(["?"] * len(cols))
        col_list = ", ".join(cols)
        sql = f"""
        INSERT INTO wellness ({col_list}) VALUES ({placeholders})
        ON CONFLICT(date_key) DO UPDATE SET
            source = excluded.source,
            ctl = COALESCE(excluded.ctl, wellness.ctl),
            atl = COALESCE(excluded.atl, wellness.atl),
            tsb = COALESCE(excluded.tsb, wellness.tsb),
            ramp_rate = COALESCE(excluded.ramp_rate, wellness.ramp_rate),
            resting_hr = COALESCE(excluded.resting_hr, wellness.resting_hr),
            hrv = COALESCE(excluded.hrv, wellness.hrv),
            hrv_sdnn = COALESCE(excluded.hrv_sdnn, wellness.hrv_sdnn),
            sleep_secs = COALESCE(excluded.sleep_secs, wellness.sleep_secs),
            sleep_score = COALESCE(excluded.sleep_score, wellness.sleep_score),
            body_battery = COALESCE(excluded.body_battery, wellness.body_battery),
            stress = COALESCE(excluded.stress, wellness.stress),
            readiness_garmin = COALESCE(excluded.readiness_garmin, wellness.readiness_garmin),
            weight_kg = COALESCE(excluded.weight_kg, wellness.weight_kg),
            steps = CASE
                WHEN excluded.steps IS NULL THEN wellness.steps
                WHEN wellness.steps IS NULL THEN excluded.steps
                ELSE MAX(excluded.steps, wellness.steps)
            END,
            active_kcal = CASE
                WHEN excluded.active_kcal IS NULL THEN wellness.active_kcal
                WHEN wellness.active_kcal IS NULL THEN excluded.active_kcal
                ELSE MAX(excluded.active_kcal, wellness.active_kcal)
            END,
            floors_ascended = CASE
                WHEN excluded.floors_ascended IS NULL THEN wellness.floors_ascended
                WHEN wellness.floors_ascended IS NULL THEN excluded.floors_ascended
                ELSE MAX(excluded.floors_ascended, wellness.floors_ascended)
            END,
            active_mins = CASE
                WHEN excluded.active_mins IS NULL THEN wellness.active_mins
                WHEN wellness.active_mins IS NULL THEN excluded.active_mins
                ELSE MAX(excluded.active_mins, wellness.active_mins)
            END,
            respiration_avg = COALESCE(excluded.respiration_avg, wellness.respiration_avg),
            subjective_legs = COALESCE(excluded.subjective_legs, wellness.subjective_legs),
            subjective_energy = COALESCE(excluded.subjective_energy, wellness.subjective_energy),
            subjective_soreness = COALESCE(excluded.subjective_soreness, wellness.subjective_soreness),
            notes = COALESCE(excluded.notes, wellness.notes),
            raw_json = COALESCE(excluded.raw_json, wellness.raw_json),
            is_demo = excluded.is_demo,
            updated_at = excluded.updated_at
        """
        with self.connect() as conn:
            conn.execute(sql, [record[c] for c in cols])

    def list_wellness(self, days: int = 90) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM wellness
                WHERE date_key >= date('now', ?)
                ORDER BY date_key ASC
                """,
                (f"-{days} days",),
            ).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["is_demo"] = bool(d.get("is_demo"))
                out.append(d)
            return out

    def clear_demo_data(self) -> None:
        with self.connect() as conn:
            conn.execute("DELETE FROM activities WHERE is_demo = 1")
            conn.execute("DELETE FROM wellness WHERE is_demo = 1")
            conn.execute("DELETE FROM ai_cache")

    def save_planned_workout(self, workout: dict[str, Any]) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO planned_workouts (
                    id, date_key, title, zone_focus, duration_min, target_tss,
                    intensity_factor, description, intervals_text, segments_json,
                    source, intervals_event_id, completed_activity_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    date_key = excluded.date_key,
                    title = excluded.title,
                    zone_focus = excluded.zone_focus,
                    duration_min = excluded.duration_min,
                    target_tss = excluded.target_tss,
                    intensity_factor = excluded.intensity_factor,
                    description = excluded.description,
                    intervals_text = excluded.intervals_text,
                    segments_json = excluded.segments_json,
                    intervals_event_id = COALESCE(excluded.intervals_event_id, planned_workouts.intervals_event_id)
                """,
                (
                    workout["id"],
                    workout["date_key"],
                    workout["title"],
                    workout["zone_focus"],
                    workout["duration_min"],
                    workout["target_tss"],
                    workout["intensity_factor"],
                    workout.get("description", ""),
                    workout["intervals_text"],
                    json.dumps(workout["segments"]),
                    workout.get("source", "ai_coach"),
                    workout.get("intervals_event_id"),
                    workout.get("completed_activity_id"),
                    workout.get("created_at") or now_iso(),
                ),
            )

    def list_planned_workouts(self, start_date: str | None = None, end_date: str | None = None) -> list[dict[str, Any]]:
        clauses = []
        params: list[Any] = []
        if start_date:
            clauses.append("date_key >= ?")
            params.append(start_date)
        if end_date:
            clauses.append("date_key <= ?")
            params.append(end_date)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM planned_workouts {where} ORDER BY date_key ASC, created_at DESC",
                params,
            ).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["segments"] = json.loads(d["segments_json"])
                out.append(d)
            return out

    def get_planned_workout(self, workout_id: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM planned_workouts WHERE id = ?", (workout_id,)
            ).fetchone()
            if not row:
                return None
            d = dict(row)
            d["segments"] = json.loads(d["segments_json"])
            return d

    def get_cache(self, cache_key: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM ai_cache WHERE cache_key = ?", (cache_key,)
            ).fetchone()
            if not row:
                return None
            d = dict(row)
            d["metadata"] = json.loads(d["metadata_json"]) if d.get("metadata_json") else {}
            return d

    def set_cache(
        self,
        cache_key: str,
        kind: str,
        model: str,
        content: str,
        reasoning_content: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        ts = now_iso()
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO ai_cache (cache_key, kind, model, content, reasoning_content, metadata_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET
                    model = excluded.model,
                    content = excluded.content,
                    reasoning_content = excluded.reasoning_content,
                    metadata_json = excluded.metadata_json,
                    created_at = excluded.created_at
                """,
                (
                    cache_key,
                    kind,
                    model,
                    content,
                    reasoning_content,
                    json.dumps(metadata or {}),
                    ts,
                ),
            )
        return {
            "cache_key": cache_key,
            "kind": kind,
            "model": model,
            "content": content,
            "reasoning_content": reasoning_content,
            "metadata": metadata or {},
            "created_at": ts,
        }

    def add_chat_message(
        self,
        role: str,
        content: str,
        model: str | None = None,
        reasoning_content: str | None = None,
    ) -> dict[str, Any]:
        ts = now_iso()
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO chat_messages (role, content, reasoning_content, model, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (role, content, reasoning_content, model, ts),
            )
            msg_id = cur.lastrowid
        return {
            "id": msg_id,
            "role": role,
            "content": content,
            "reasoning_content": reasoning_content,
            "model": model,
            "created_at": ts,
        }

    def list_chat_messages(self, limit: int = 50) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM chat_messages ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in reversed(rows)]

    def clear_chat(self) -> None:
        with self.connect() as conn:
            conn.execute("DELETE FROM chat_messages")

    def add_ftp_entry(self, date_key: str, ftp_w: int, source: str = "manual", note: str = "") -> dict[str, Any]:
        ts = now_iso()
        with self.connect() as conn:
            cur = conn.execute(
                "INSERT INTO ftp_history (date_key, ftp_w, source, note, created_at) VALUES (?, ?, ?, ?, ?)",
                (date_key, int(round(ftp_w)), source, note, ts),
            )
            rid = cur.lastrowid
        return {"id": rid, "date_key": date_key, "ftp_w": int(round(ftp_w)), "source": source, "note": note, "created_at": ts}

    def list_ftp_history(self, limit: int = 100) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM ftp_history ORDER BY date_key ASC, id ASC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def has_notification_ref(self, kind: str, ref_key: str) -> bool:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM notification_log WHERE kind = ? AND ref_key = ? AND status = 'sent' LIMIT 1",
                (kind, ref_key),
            ).fetchone()
            return row is not None

    def list_sent_notification_refs(self, kind: str) -> list[str]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT DISTINCT ref_key FROM notification_log WHERE kind = ? AND status = 'sent' AND ref_key IS NOT NULL",
                (kind,),
            ).fetchall()
            return [str(r["ref_key"]) for r in rows]

    def log_notification(
        self,
        kind: str,
        title: str,
        message: str,
        ref_key: str | None = None,
        status: str = "sent",
        error: str | None = None,
    ) -> dict[str, Any]:
        ts = now_iso()
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO notification_log (kind, ref_key, title, message, status, error, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (kind, ref_key, title, message, status, error, ts),
            )
            nid = cur.lastrowid
        return {
            "id": nid,
            "kind": kind,
            "ref_key": ref_key,
            "title": title,
            "message": message,
            "status": status,
            "error": error,
            "created_at": ts,
        }

    def list_notifications(self, limit: int = 25) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM notification_log ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def add_health_event(
        self,
        date_key: str,
        category: str,
        detail: str = "",
        time_of_day: str = "",
        intensity: int | None = None,
        source: str = "coach_chat",
    ) -> dict[str, Any]:
        ts = now_iso()
        norm_cat = "_".join(category.strip().lower().replace("-", "_").split())
        with self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO health_events (date_key, category, detail, time_of_day, intensity, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (date_key, norm_cat, detail.strip(), time_of_day.strip(), intensity, source, ts),
            )
            eid = cur.lastrowid
        return {
            "id": eid,
            "date_key": date_key,
            "category": norm_cat,
            "detail": detail.strip(),
            "time_of_day": time_of_day.strip(),
            "intensity": intensity,
            "source": source,
            "created_at": ts,
        }

    def list_health_events(
        self,
        days: int = 90,
        category: str | None = None,
        start_date: str | None = None,
        end_date: str | None = None,
        limit: int = 500,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if category and category != "all":
            norm_cat = "_".join(category.strip().lower().replace("-", "_").split())
            clauses.append("category = ?")
            params.append(norm_cat)
        if start_date:
            clauses.append("date_key >= ?")
            params.append(start_date)
        elif days > 0:
            clauses.append("date_key >= date('now', ?)")
            params.append(f"-{days} days")
        if end_date:
            clauses.append("date_key <= ?")
            params.append(end_date)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM health_events {where} ORDER BY date_key DESC, id DESC LIMIT ?"
        params.append(limit)
        with self.connect() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    def delete_health_event(self, event_id: int) -> bool:
        with self.connect() as conn:
            cur = conn.execute("DELETE FROM health_events WHERE id = ?", (event_id,))
            return cur.rowcount > 0

    def upsert_bedroom_climate(self, record: dict[str, Any]) -> dict[str, Any]:
        ts = now_iso()
        dk = record["date_key"]
        vals = (
            dk,
            record.get("temp_avg_c"),
            record.get("temp_min_c"),
            record.get("temp_max_c"),
            record.get("humidity_avg_pct"),
            record.get("pm25_avg"),
            record.get("source") or "home_assistant",
            ts,
        )
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO bedroom_climate (
                    date_key, temp_avg_c, temp_min_c, temp_max_c,
                    humidity_avg_pct, pm25_avg, source, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(date_key) DO UPDATE SET
                    temp_avg_c = COALESCE(excluded.temp_avg_c, bedroom_climate.temp_avg_c),
                    temp_min_c = COALESCE(excluded.temp_min_c, bedroom_climate.temp_min_c),
                    temp_max_c = COALESCE(excluded.temp_max_c, bedroom_climate.temp_max_c),
                    humidity_avg_pct = COALESCE(excluded.humidity_avg_pct, bedroom_climate.humidity_avg_pct),
                    pm25_avg = COALESCE(excluded.pm25_avg, bedroom_climate.pm25_avg),
                    source = excluded.source,
                    updated_at = excluded.updated_at
                """,
                vals,
            )
            row = conn.execute(
                "SELECT * FROM bedroom_climate WHERE date_key = ?", (dk,)
            ).fetchone()
            return dict(row) if row else {"date_key": dk}

    def list_bedroom_climate(self, days: int = 90) -> list[dict[str, Any]]:
        with self.connect() as conn:
            if days > 0:
                rows = conn.execute(
                    """
                    SELECT * FROM bedroom_climate
                    WHERE date_key >= date('now', ?)
                    ORDER BY date_key ASC
                    """,
                    (f"-{days} days",),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM bedroom_climate ORDER BY date_key ASC"
                ).fetchall()
            return [dict(r) for r in rows]
