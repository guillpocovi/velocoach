from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import httpx

from .commute_classifier import classify_activity
from .config import get_data_dir
from .db import Database, now_iso

BASE_URL = "https://intervals.icu/api/v1"


def _auth(api_key: str) -> tuple[str, str]:
    return ("API_KEY", api_key)


async def test_intervals_connection(athlete_id: str, api_key: str) -> dict[str, Any]:
    url = f"{BASE_URL}/athlete/{athlete_id}"
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(url, auth=_auth(api_key))
        resp.raise_for_status()
        data = resp.json()
    sport_settings = data.get("sportSettings") or []
    ride_cfg = next(
        (s for s in sport_settings if "Ride" in (s.get("types") or [])),
        sport_settings[0] if sport_settings else {},
    )
    return {
        "ok": True,
        "id": data.get("id"),
        "name": data.get("name"),
        "ftp": ride_cfg.get("ftp") or data.get("icu_ftp"),
        "lthr": ride_cfg.get("lthr") or data.get("icu_lthr"),
        "max_hr": ride_cfg.get("max_hr") or data.get("icu_max_hr"),
        "weight_kg": data.get("icu_weight"),
    }


def _extract_zones(raw_zones: Any) -> dict[str, float] | None:
    if not raw_zones:
        return None
    if isinstance(raw_zones, list):
        out: dict[str, float] = {}
        for idx, item in enumerate(raw_zones, start=1):
            if isinstance(item, dict):
                key = str(item.get("id") or f"z{idx}").lower()
                out[key] = float(item.get("secs") or 0)
            elif isinstance(item, (int, float)):
                out[f"z{idx}"] = float(item)
        return out
    return None


async def sync_intervals(db: Database, days: int = 90) -> dict[str, Any]:
    settings = db.get_all_settings()
    cfg = settings["intervals"]
    athlete_id = (cfg.get("athlete_id") or "").strip()
    api_key = (cfg.get("api_key") or "").strip()
    if not athlete_id or not api_key:
        raise ValueError("Intervals.icu athlete_id and api_key are required.")

    newest = date.today().isoformat()
    oldest = (date.today() - timedelta(days=days)).isoformat()

    async with httpx.AsyncClient(timeout=30) as client:
        profile_r = await client.get(f"{BASE_URL}/athlete/{athlete_id}", auth=_auth(api_key))
        profile_r.raise_for_status()
        profile = profile_r.json()

        act_r = await client.get(
            f"{BASE_URL}/athlete/{athlete_id}/activities",
            params={"oldest": oldest, "newest": newest},
            auth=_auth(api_key),
        )
        act_r.raise_for_status()
        raw_activities = act_r.json()

        well_r = await client.get(
            f"{BASE_URL}/athlete/{athlete_id}/wellness",
            params={"oldest": oldest, "newest": newest},
            auth=_auth(api_key),
        )
        well_r.raise_for_status()
        raw_wellness = well_r.json()

    # Clear demo rows on first real sync
    if settings.get("demo_mode"):
        db.clear_demo_data()
        db.update_setting("demo_mode", False)

    # Refresh athlete FTP / weight / HR from Intervals profile if present
    sport_settings = profile.get("sportSettings") or []
    ride_cfg = next(
        (s for s in sport_settings if "Ride" in (s.get("types") or [])),
        {},
    )
    athlete_patch: dict[str, Any] = {}
    if profile.get("name"):
        athlete_patch["name"] = profile["name"]
    if ride_cfg.get("ftp"):
        athlete_patch["ftp"] = int(round(ride_cfg["ftp"]))
    if ride_cfg.get("lthr"):
        athlete_patch["lthr"] = int(round(ride_cfg["lthr"]))
    if ride_cfg.get("max_hr"):
        athlete_patch["max_hr"] = int(round(ride_cfg["max_hr"]))
    if profile.get("icu_weight"):
        athlete_patch["weight_kg"] = round(float(profile["icu_weight"]), 1)
    if athlete_patch:
        db.update_setting("athlete", athlete_patch)
        settings = db.get_all_settings()

    commute_rules = settings["commute_rules"]
    athlete = settings["athlete"]
    auto_upload = bool(settings["strava"].get("auto_upload_non_commutes"))

    synced_acts = 0
    for item in raw_activities:
        act_type = item.get("type") or "Ride"
        act_type_l = act_type.lower()
        # Keep cycling rides, strength/weight sessions, and outdoor cross-training (Walk/Hike/Run/Trail/Swim/Ski)
        is_cycling = "ride" in act_type_l or "cycl" in act_type_l
        is_strength = any(k in act_type_l for k in ("weight", "strength", "gym"))
        is_cross = any(k in act_type_l for k in ("walk", "hike", "run", "trail", "swim", "ski", "row"))
        if not (is_cycling or is_strength or is_cross):
            continue

        start_local = item.get("start_date_local") or f"{date.today().isoformat()}T08:00:00"
        date_key = start_local[:10]
        start_ll = item.get("start_latlng") or []
        end_ll = item.get("end_latlng") or []
        source = (item.get("source") or "INTERVALS").upper()
        strava_id = item.get("strava_id") or (item.get("external_id") if source == "STRAVA" else None)

        normalized = {
            "id": f"icu:{item['id']}",
            "external_id": str(item["id"]),
            "source": source,
            "start_date_local": start_local,
            "date_key": date_key,
            "name": item.get("name") or f"{act_type}",
            "activity_type": act_type,
            "trainer": 1 if item.get("trainer") else 0,
            "distance_m": float(item.get("distance") or 0),
            "moving_time_s": int(item.get("moving_time") or item.get("elapsed_time") or 0),
            "elapsed_time_s": int(item.get("elapsed_time") or item.get("moving_time") or 0),
            "elevation_m": float(item.get("total_elevation_gain") or 0),
            "avg_watts": item.get("icu_average_watts") or item.get("average_watts"),
            "normalized_watts": item.get("icu_weighted_avg_watts"),
            "max_watts": item.get("max_watts"),
            "avg_hr": item.get("average_heartrate"),
            "max_hr": item.get("max_heartrate"),
            "tss": float(item.get("icu_training_load") or 0),
            "intensity_factor": (float(item["icu_intensity"]) / 100.0) if item.get("icu_intensity") else None,
            "efficiency_factor": item.get("icu_efficiency_factor"),
            "decoupling": item.get("decoupling"),
            "variability_index": item.get("icu_variability_index"),
            "calories": item.get("calories"),
            "start_lat": float(start_ll[0]) if len(start_ll) == 2 and start_ll[0] is not None else None,
            "start_lng": float(start_ll[1]) if len(start_ll) == 2 and start_ll[1] is not None else None,
            "end_lat": float(end_ll[0]) if len(end_ll) == 2 and end_ll[0] is not None else None,
            "end_lng": float(end_ll[1]) if len(end_ll) == 2 and end_ll[1] is not None else None,
            "gear_name": (item.get("gear") or {}).get("name") if isinstance(item.get("gear"), dict) else None,
            "raw_commute_flag": bool(item.get("commute")),
            "strava_activity_id": str(strava_id) if strava_id else None,
        }

        cls = classify_activity(normalized, commute_rules, athlete, auto_upload_non_commutes=auto_upload)
        normalized.update(
            {
                "category": cls.category,
                "category_auto": cls.category,
                "category_override": 0,
                "classification_reason": cls.reason,
                "classification_confidence": cls.confidence,
                "strava_status": cls.default_strava_status,
                "power_zones_json": json.dumps(_extract_zones(item.get("icu_zone_times"))),
                "hr_zones_json": json.dumps(_extract_zones(item.get("icu_hr_zone_times"))),
                "raw_json": json.dumps(item),
                "is_demo": 0,
            }
        )
        db.upsert_activity(normalized)
        synced_acts += 1

    synced_well = 0
    for w in raw_wellness:
        dk = w.get("id")
        if not dk:
            continue
        ctl = w.get("ctl")
        atl = w.get("atl")
        tsb = (ctl - atl) if (ctl is not None and atl is not None) else None
        db.upsert_wellness(
            {
                "date_key": dk,
                "source": "intervals",
                "ctl": ctl,
                "atl": atl,
                "tsb": tsb,
                "ramp_rate": w.get("rampRate"),
                "resting_hr": w.get("restingHR"),
                "hrv": w.get("hrv"),
                "hrv_sdnn": w.get("hrvSDNN"),
                "sleep_secs": w.get("sleepSecs"),
                "sleep_score": w.get("sleepScore"),
                "body_battery": w.get("bodyBattery"),
                "stress": w.get("stress"),
                "readiness_garmin": w.get("readiness"),
                "weight_kg": w.get("weight"),
                "steps": int(round(float(w["steps"]))) if w.get("steps") is not None else None,
                "respiration_avg": round(float(w["respiration"]), 1) if w.get("respiration") is not None else None,
                "raw_json": json.dumps(w),
                "is_demo": 0,
            }
        )
        synced_well += 1

    db.update_setting("intervals", {"last_sync": now_iso()})
    return {
        "ok": True,
        "activities_synced": synced_acts,
        "wellness_days_synced": synced_well,
        "synced_at": now_iso(),
    }


async def download_intervals_fit(api_key: str, external_id: str) -> Path:
    """Download original .fit (or .fit.gz) file from Intervals.icu into local data/fits/ cache."""
    fits_dir = get_data_dir() / "fits"
    async with httpx.AsyncClient(timeout=45, follow_redirects=True) as client:
        # Try /file (original uploaded file) first, fall back to /fit-file (Intervals-generated FIT)
        resp = await client.get(f"{BASE_URL}/activity/{external_id}/file", auth=_auth(api_key))
        if resp.status_code in (404, 422):
            resp = await client.get(f"{BASE_URL}/activity/{external_id}/fit-file", auth=_auth(api_key))
        resp.raise_for_status()
        content = resp.content
        is_gz = content[:2] == b"\x1f\x8b"
        ext = ".fit.gz" if is_gz else ".fit"
        out_path = fits_dir / f"{external_id}{ext}"
        out_path.write_bytes(content)
        return out_path


async def update_intervals_activity(
    api_key: str,
    external_id: str,
    *,
    name: str | None = None,
    activity_type: str | None = None,
) -> dict[str, Any]:
    """Update an activity's name and/or sport type (e.g. GravelRide -> Ride) on Intervals.icu."""
    payload: dict[str, Any] = {}
    if name is not None:
        payload["name"] = name
    if activity_type is not None:
        payload["type"] = activity_type
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.put(
            f"{BASE_URL}/activity/{external_id}",
            auth=_auth(api_key),
            json=payload,
        )
        resp.raise_for_status()
        return resp.json()


async def push_workout_to_intervals(
    athlete_id: str,
    api_key: str,
    date_key: str,
    title: str,
    description: str,
    intervals_text: str,
) -> dict[str, Any]:
    """
    Push a structured workout to Intervals.icu calendar.
    Intervals.icu automatically syncs calendar workouts to Garmin Connect and Zwift.
    """
    url = f"{BASE_URL}/athlete/{athlete_id}/events"
    payload = {
        "category": "WORKOUT",
        "start_date_local": f"{date_key}T00:00:00",
        "type": "Ride",
        "name": title,
        "description": intervals_text,
    }
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(url, auth=_auth(api_key), json=payload)
        resp.raise_for_status()
        return resp.json()


async def update_intervals_ftp(athlete_id: str, api_key: str, ftp_w: int) -> dict[str, Any]:
    """Update Ride FTP in Intervals.icu sport settings."""
    url = f"{BASE_URL}/athlete/{athlete_id}/sport-settings/Ride"
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.put(url, auth=_auth(api_key), json={"ftp": int(round(ftp_w))})
        resp.raise_for_status()
        return resp.json()
