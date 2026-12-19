from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env", override=False)


def get_data_dir() -> Path:
    raw = os.getenv("VELOCOACH_DATA_DIR", "./data")
    p = Path(raw)
    if not p.is_absolute():
        p = (REPO_ROOT / p).resolve()
    p.mkdir(parents=True, exist_ok=True)
    (p / "fits").mkdir(parents=True, exist_ok=True)
    (p / "garmin_tokens").mkdir(parents=True, exist_ok=True)
    return p


def get_db_path() -> Path:
    return get_data_dir() / "velocoach.db"


DEFAULT_SETTINGS: dict = {
    "demo_mode": True,
    "athlete": {
        "name": "Guillermo",
        "ftp": 265,
        "max_hr": 186,
        "lthr": 170,
        "resting_hr_baseline": 48,
        "weight_kg": 74.0,
        "weekly_target_hours": 8.5,
        "goal": "Build FTP & all-round cycling fitness while balancing weekday commutes, indoor Zwift, outdoor rides, and strength",
        "commute_days": ["Mon", "Tue", "Wed", "Thu", "Fri"],
        "commute_one_way_km": 11.5,
        "preferred_zwift_days": ["Tue", "Thu"],
        "preferred_outdoor_days": ["Sat"],
        "preferred_strength_days": ["Mon", "Thu"],
        "weekly_workouts_target": 3,
        "weekly_strength_target": 2,
    },
    "commute_rules": {
        "home_lat": 55.6761,
        "home_lng": 12.5683,
        "work_lat": 55.7120,
        "work_lng": 12.5785,
        "geofence_radius_m": 450,
        "commuter_bike_keywords": ["commuter", "gravel", "city", "winter"],
        "title_keywords": ["commute", "to work", "from work", "til arbejde", "fra arbejde", "office"],
        "extended_distance_multiplier": 1.65,
        "max_commute_if_warning": 0.72,
    },
    "intervals": {
        "athlete_id": os.getenv("INTERVALS_ATHLETE_ID", ""),
        "api_key": os.getenv("INTERVALS_API_KEY", ""),
        "last_sync": None,
    },
    "garmin": {
        "enabled": False,
        "email": "",
        "connected": False,
        "last_sync": None,
    },
    "strava": {
        "client_id": os.getenv("STRAVA_CLIENT_ID", ""),
        "client_secret": os.getenv("STRAVA_CLIENT_SECRET", ""),
        "redirect_uri": os.getenv(
            "STRAVA_REDIRECT_URI",
            "http://192.168.1.160:8090/api/strava/callback",
        ),
        "auto_upload_non_commutes": False,  # Safe Review Mode by default
        "access_token": "",
        "refresh_token": "",
        "expires_at": 0,
        "athlete_name": "",
    },
    "llm": {
        "base_url": os.getenv("LLM_BASE_URL", "http://192.168.1.155:9931"),
        "api_key": os.getenv("LLM_API_KEY", ""),
        "fast_model": os.getenv("LLM_FAST_MODEL", "Qwen3.5-4B-Q4_K_M"),
        "coach_model": os.getenv("LLM_COACH_MODEL", "Qwen4-35B-A3B"),
        "think_model": os.getenv("LLM_THINK_MODEL", "Qwen4-35B-A3B-think"),
        "timeout_seconds": 120,
    },
    "notifications": {
        "enabled": False,
        "ha_url": os.getenv("HA_URL", "http://192.168.1.43:8123"),
        "ha_token": os.getenv("HA_TOKEN", ""),
        "ha_notify_service": os.getenv("HA_NOTIFY_SERVICE", "mobile_app_motorola_edge_60_pro"),
        "app_url": os.getenv("VELOCOACH_PUBLIC_URL", "http://192.168.1.160:8090"),
        "morning_enabled": True,
        "morning_time": "06:45",
        "evening_enabled": True,
        "evening_time": "20:30",
        "post_training_enabled": True,
        "post_commute_enabled": True,
        "poll_interval_min": 15,
        "garmin_poll_interval_min": 180,
        "last_morning_date": None,
        "last_evening_date": None,
        "last_poll_at": None,
        "last_garmin_poll_at": None,
    },
}
