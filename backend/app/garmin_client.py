from __future__ import annotations

import asyncio
import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .config import get_data_dir
from .db import Database, now_iso


def _token_dir() -> Path:
    d = get_data_dir() / "garmin_tokens"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _connect_garmin_sync(email: str | None = None, password: str | None = None) -> Any:
    """
    Connect directly to Garmin Connect using local OAuth tokens stored strictly
    inside VeloCoach's own data/garmin_tokens/ directory (zero Home Assistant involvement).
    """
    from garminconnect import Garmin

    tok_dir = _token_dir()
    token_files = list(tok_dir.glob("*.json"))

    if token_files and not password:
        client = Garmin()
        client.login(str(tok_dir))
        return client

    if not email or not password:
        raise ValueError("Garmin email and password are required for initial token login.")

    client = Garmin(email=email, password=password)
    client.login()
    client.garth.dump(str(tok_dir))
    return client


async def login_garmin(db: Database, email: str, password: str) -> dict[str, Any]:
    def _do() -> str:
        client = _connect_garmin_sync(email=email, password=password)
        return client.get_full_name() or email

    full_name = await asyncio.to_thread(_do)
    db.update_setting(
        "garmin",
        {
            "enabled": True,
            "email": email,
            "connected": True,
            "last_sync": now_iso(),
        },
    )
    return {"ok": True, "name": full_name, "token_storage": "local_db_dir"}


async def sync_garmin_wellness(db: Database, days: int = 21) -> dict[str, Any]:
    """
    Pull Garmin-native daily health metrics (Body Battery, Stress, Sleep Score,
    HRV, Resting HR, Training Readiness) directly into VeloCoach's local SQLite DB.
    """
    def _do() -> list[dict[str, Any]]:
        client = _connect_garmin_sync()
        results: list[dict[str, Any]] = []
        today = date.today()
        for offset in range(days):
            d = today - timedelta(days=offset)
            dk = d.isoformat()
            row: dict[str, Any] = {"date_key": dk, "source": "garmin_direct", "is_demo": 0}
            raw_bundle: dict[str, Any] = {}

            try:
                stats = client.get_stats(dk) or {}
                raw_bundle["stats"] = stats
                if stats.get("restingHeartRate"):
                    row["resting_hr"] = float(stats["restingHeartRate"])
                if stats.get("bodyBatteryMostRecentValue") is not None:
                    row["body_battery"] = float(stats["bodyBatteryMostRecentValue"])
                elif stats.get("bodyBatteryHighestValue") is not None:
                    row["body_battery"] = float(stats["bodyBatteryHighestValue"])
                if stats.get("averageStressLevel") is not None and stats["averageStressLevel"] >= 0:
                    row["stress"] = float(stats["averageStressLevel"])
            except Exception:
                pass

            try:
                sleep = client.get_sleep_data(dk) or {}
                dto = sleep.get("dailySleepDTO") or {}
                if dto.get("sleepTimeSeconds"):
                    row["sleep_secs"] = int(dto["sleepTimeSeconds"])
                scores = dto.get("sleepScores") or {}
                overall = (scores.get("overall") or {}).get("value")
                if overall is not None:
                    row["sleep_score"] = float(overall)
            except Exception:
                pass

            try:
                hrv = client.get_hrv_data(dk) or {}
                summary = hrv.get("hrvSummary") or {}
                if summary.get("lastNightAvg") is not None:
                    row["hrv"] = float(summary["lastNightAvg"])
            except Exception:
                pass

            try:
                tr = client.get_training_readiness(dk)
                if isinstance(tr, list) and tr:
                    score = tr[0].get("score")
                    if score is not None:
                        row["readiness_garmin"] = float(score)
                elif isinstance(tr, dict) and tr.get("score") is not None:
                    row["readiness_garmin"] = float(tr["score"])
            except Exception:
                pass

            if len(row) > 3:
                row["raw_json"] = json.dumps(raw_bundle)
                results.append(row)
        return results

    rows = await asyncio.to_thread(_do)
    if db.get_setting("demo_mode") and rows:
        db.clear_demo_data()
        db.update_setting("demo_mode", False)

    for r in rows:
        db.upsert_wellness(r)
    db.update_setting("garmin", {"connected": True, "last_sync": now_iso()})
    return {"ok": True, "wellness_days_synced": len(rows), "synced_at": now_iso()}
