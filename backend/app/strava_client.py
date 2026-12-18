from __future__ import annotations

import asyncio
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

from .db import Database
from .intervals_client import download_intervals_fit

STRAVA_AUTH_URL = "https://www.strava.com/oauth/authorize"
STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token"
STRAVA_API = "https://www.strava.com/api/v3"


def get_strava_auth_url(db: Database) -> str:
    cfg = db.get_setting("strava")
    client_id = (cfg.get("client_id") or "").strip()
    redirect_uri = (cfg.get("redirect_uri") or "").strip()
    if not client_id:
        raise ValueError("Configure Strava Client ID in Settings first.")
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "approval_prompt": "auto",
        "scope": "read,activity:read_all,activity:write",
    }
    return f"{STRAVA_AUTH_URL}?{urlencode(params)}"


async def exchange_strava_code(db: Database, code: str) -> dict[str, Any]:
    cfg = db.get_setting("strava")
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            STRAVA_TOKEN_URL,
            data={
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "code": code,
                "grant_type": "authorization_code",
            },
        )
        resp.raise_for_status()
        data = resp.json()

    athlete = data.get("athlete") or {}
    athlete_name = f"{athlete.get('firstname', '')} {athlete.get('lastname', '')}".strip()
    db.update_setting(
        "strava",
        {
            "access_token": data["access_token"],
            "refresh_token": data["refresh_token"],
            "expires_at": int(data["expires_at"]),
            "athlete_name": athlete_name,
        },
    )
    return {"ok": True, "athlete_name": athlete_name}


async def ensure_strava_token(db: Database) -> str:
    cfg = db.get_setting("strava")
    access_token = (cfg.get("access_token") or "").strip()
    refresh_token = (cfg.get("refresh_token") or "").strip()
    expires_at = int(cfg.get("expires_at") or 0)
    if not access_token or not refresh_token:
        raise ValueError("Strava is not connected yet. Connect via Settings → Strava.")

    if time.time() < expires_at - 120:
        return access_token

    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            STRAVA_TOKEN_URL,
            data={
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    db.update_setting(
        "strava",
        {
            "access_token": data["access_token"],
            "refresh_token": data["refresh_token"],
            "expires_at": int(data["expires_at"]),
        },
    )
    return data["access_token"]


async def _find_duplicate_on_strava(
    access_token: str,
    start_date_local: str,
    distance_m: float,
) -> str | None:
    """Check recent Strava activities to prevent duplicating rides already synced (e.g., via Zwift)."""
    try:
        dt = datetime.fromisoformat(start_date_local.replace("Z", "+00:00"))
        epoch = int(dt.timestamp())
    except Exception:
        return None

    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(
            f"{STRAVA_API}/athlete/activities",
            headers={"Authorization": f"Bearer {access_token}"},
            params={"after": epoch - 7200, "before": epoch + 7200, "per_page": 20},
        )
        if resp.status_code != 200:
            return None
        items = resp.json()

    for item in items:
        s_local = item.get("start_date_local") or ""
        try:
            s_dt = datetime.fromisoformat(s_local.replace("Z", "+00:00"))
            time_diff = abs((s_dt.replace(tzinfo=None) - dt.replace(tzinfo=None)).total_seconds())
        except Exception:
            continue
        s_dist = float(item.get("distance") or 0)
        dist_ok = (distance_m < 100) or (abs(s_dist - distance_m) <= max(400.0, distance_m * 0.06))
        if time_diff <= 360 and dist_ok:
            return str(item["id"])
    return None


async def upload_activity_to_strava(db: Database, activity_id: str, force: bool = False) -> dict[str, Any]:
    """
    Selectively upload a non-commute activity's original .fit file to Strava,
    with automatic duplicate detection and clean status tracking.
    """
    act = db.get_activity(activity_id)
    if not act:
        raise ValueError("Activity not found.")
    if act.get("is_demo"):
        # Safe simulation in demo mode so user can test the workflow without touching Strava
        fake_id = f"demo-strava-{abs(hash(activity_id)) % 900000 + 100000}"
        with db.connect() as conn:
            conn.execute(
                "UPDATE activities SET strava_status = 'uploaded', strava_activity_id = ?, strava_error = NULL WHERE id = ?",
                (fake_id, activity_id),
            )
        return {"ok": True, "simulated": True, "strava_activity_id": fake_id}

    if act["category"] == "commute" and not force:
        raise ValueError("Activity is classified as a commute. Override category or pass force=True to upload.")

    access_token = await ensure_strava_token(db)

    # 1. Duplicate check
    existing_id = await _find_duplicate_on_strava(
        access_token, act["start_date_local"], float(act.get("distance_m") or 0)
    )
    if existing_id:
        with db.connect() as conn:
            conn.execute(
                "UPDATE activities SET strava_status = 'already_on_strava', strava_activity_id = ?, strava_error = NULL WHERE id = ?",
                (existing_id, activity_id),
            )
        return {"ok": True, "duplicate_found": True, "strava_activity_id": existing_id}

    # 2. Obtain original .fit file (cached or via Intervals.icu)
    fit_path = Path(act["fit_cached_path"]) if act.get("fit_cached_path") else None
    if not fit_path or not fit_path.exists():
        icu_key = db.get_setting("intervals").get("api_key")
        if not icu_key or not act.get("external_id"):
            raise ValueError("Original .fit file not available; Intervals.icu API key is required.")
        fit_path = await download_intervals_fit(icu_key, act["external_id"])
        with db.connect() as conn:
            conn.execute("UPDATE activities SET fit_cached_path = ? WHERE id = ?", (str(fit_path), activity_id))

    data_type = "fit.gz" if fit_path.name.endswith(".gz") else "fit"
    async with httpx.AsyncClient(timeout=45) as client:
        with fit_path.open("rb") as fh:
            resp = await client.post(
                f"{STRAVA_API}/uploads",
                headers={"Authorization": f"Bearer {access_token}"},
                data={
                    "data_type": data_type,
                    "name": act["name"],
                    "commute": "1" if act["category"] in ("commute", "commute_extended") else "0",
                    "trainer": "1" if act.get("trainer") else "0",
                },
                files={"file": (fit_path.name, fh, "application/octet-stream")},
            )
        resp.raise_for_status()
        upload_data = resp.json()
        upload_id = upload_data["id"]

        # Poll Strava upload processing briefly (up to 15s)
        strava_act_id = upload_data.get("activity_id")
        error_msg = upload_data.get("error")
        for _ in range(5):
            if strava_act_id or error_msg:
                break
            await asyncio.sleep(2.5)
            check = await client.get(
                f"{STRAVA_API}/uploads/{upload_id}",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if check.status_code == 200:
                ud = check.json()
                strava_act_id = ud.get("activity_id")
                error_msg = ud.get("error")

    if error_msg:
        with db.connect() as conn:
            conn.execute(
                "UPDATE activities SET strava_status = 'failed', strava_error = ? WHERE id = ?",
                (str(error_msg), activity_id),
            )
        return {"ok": False, "error": str(error_msg)}

    with db.connect() as conn:
        conn.execute(
            "UPDATE activities SET strava_status = 'uploaded', strava_activity_id = ?, strava_error = NULL WHERE id = ?",
            (str(strava_act_id or upload_id), activity_id),
        )
    return {"ok": True, "strava_activity_id": str(strava_act_id or upload_id)}
