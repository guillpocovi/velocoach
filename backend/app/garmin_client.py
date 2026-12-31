from __future__ import annotations

import asyncio
import json
import secrets
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .config import get_data_dir
from .db import Database, now_iso

# Short-lived in-memory MFA session store: session_id -> (expires_epoch, email, client_state)
_PENDING_MFA: dict[str, tuple[float, str, dict[str, Any]]] = {}
_MFA_TTL_SECONDS = 600


def _token_dir() -> Path:
    d = get_data_dir() / "garmin_tokens"
    d.mkdir(mode=0o700, parents=True, exist_ok=True)
    return d


def _prune_expired_mfa() -> None:
    now = time.time()
    expired = [k for k, (exp, _, _) in _PENDING_MFA.items() if exp < now]
    for k in expired:
        _PENDING_MFA.pop(k, None)


def _connect_garmin_from_tokens() -> Any:
    """
    Reconnect directly to Garmin Connect using persistent local OAuth tokens stored
    strictly inside VeloCoach's own data/garmin_tokens/ directory (zero Home Assistant).
    """
    from garminconnect import Garmin

    tok_dir = _token_dir()
    if not any(tok_dir.iterdir()):
        raise ValueError("Garmin Connect is not authenticated yet. Authenticate in Settings first.")
    client = Garmin()
    client.login(str(tok_dir))
    return client


async def login_garmin(db: Database, email: str, password: str) -> dict[str, Any]:
    """
    Step 1 of Garmin Connect login (supports email/app 2FA via return_on_mfa=True).
    """
    from garminconnect import Garmin

    def _do() -> tuple[str | None, Any, str]:
        client = Garmin(email=email, password=password, return_on_mfa=True)
        status, state = client.login()
        if status == "needs_mfa":
            return "needs_mfa", state, ""
        client.client.dump(str(_token_dir()))
        return None, None, client.get_full_name() or email

    status, client_state, full_name = await asyncio.to_thread(_do)
    _prune_expired_mfa()

    if status == "needs_mfa":
        session_id = secrets.token_urlsafe(16)
        _PENDING_MFA[session_id] = (time.time() + _MFA_TTL_SECONDS, email, client_state)
        db.update_setting("garmin", {"email": email})
        return {
            "ok": True,
            "needs_mfa": True,
            "mfa_session_id": session_id,
            "message": "Garmin emailed you a verification code. Paste the code below to finish connecting.",
        }

    db.update_setting(
        "garmin",
        {
            "enabled": True,
            "email": email,
            "connected": True,
            "last_sync": now_iso(),
        },
    )
    return {"ok": True, "needs_mfa": False, "name": full_name, "token_storage": "local_db_dir"}


async def complete_garmin_mfa(db: Database, mfa_session_id: str, mfa_code: str) -> dict[str, Any]:
    """
    Step 2 of Garmin Connect login: submit the emailed verification code and persist local tokens.
    """
    from garminconnect import Garmin

    _prune_expired_mfa()
    entry = _PENDING_MFA.get(mfa_session_id)
    if not entry:
        raise ValueError("MFA session expired or not found. Click 'Authenticate Local Token' again.")
    _, email, client_state = entry
    code = mfa_code.strip().replace(" ", "")
    if not code:
        raise ValueError("Please enter the verification code from Garmin.")

    def _do() -> str:
        client = Garmin()
        client.resume_login(client_state, code)
        client.client.dump(str(_token_dir()))
        return client.get_full_name() or email

    full_name = await asyncio.to_thread(_do)
    _PENDING_MFA.pop(mfa_session_id, None)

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
        client = _connect_garmin_from_tokens()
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
                if stats.get("totalSteps") is not None:
                    row["steps"] = int(round(float(stats["totalSteps"])))
                if stats.get("activeKilocalories") is not None:
                    row["active_kcal"] = round(float(stats["activeKilocalories"]), 1)
                if stats.get("floorsAscended") is not None:
                    row["floors_ascended"] = round(float(stats["floorsAscended"]), 1)
                act_s = stats.get("activeSeconds")
                hi_s = stats.get("highlyActiveSeconds")
                if act_s is not None or hi_s is not None:
                    row["active_mins"] = int(round(((act_s or 0) + (hi_s or 0)) / 60.0))
                if stats.get("avgWakingRespirationValue") is not None:
                    row["respiration_avg"] = round(float(stats["avgWakingRespirationValue"]), 1)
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
