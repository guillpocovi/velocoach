from __future__ import annotations

from contextlib import asynccontextmanager
import asyncio
import gzip
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .commute_classifier import classify_activity
from .config import REPO_ROOT
from .correlations import compute_health_correlations
from .db import Database, now_iso
from .demo_seed import seed_demo_data
from .garmin_client import complete_garmin_mfa, login_garmin, sync_garmin_wellness
from .intervals_client import (
    download_intervals_fit,
    push_workout_to_intervals,
    sync_intervals,
    test_intervals_connection,
    update_intervals_activity,
    update_intervals_ftp,
)
from .llm_coach import (
    chat_with_coach,
    check_llm_health,
    generate_activity_debrief,
    generate_ai_workout,
    generate_ftp_analysis,
    get_or_generate_evening_briefing,
    get_or_generate_morning_briefing,
    get_or_generate_weekly_plan,
)
from .notifier import send_ha_push
from .scheduler import (
    run_activity_poll_job,
    run_evening_briefing_job,
    run_morning_briefing_job,
    scheduler_loop,
)
from .physiology import (
    build_coach_context,
    build_weekly_plan,
    compute_commute_analytics,
    compute_ftp_intelligence,
    compute_history_analytics,
    compute_pmc_series,
    compute_progression_levels,
    compute_readiness,
    recommend_next_focus,
)
from .strava_client import (
    exchange_strava_code,
    get_strava_auth_url,
    upload_activity_to_strava,
)
from .workouts import (
    WORKOUT_LIBRARY,
    expand_segments_for_chart,
    pick_recommended_workout,
    serialize_template,
    to_intervals_workout_text,
    to_zwo_xml,
    validate_custom_segments,
)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(scheduler_loop(db, _compute_full_state))
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="VeloCoach AI", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

db = Database()


def _ensure_initial_demo_data() -> None:
    """On first launch with an empty DB and demo_mode=True, seed realistic 90-day commuter + Zwift history."""
    if db.get_setting("demo_mode"):
        acts = db.list_activities(days=120, limit=1)
        if not acts:
            seed_demo_data(db, days=90)


_ensure_initial_demo_data()


def _compute_full_state(days: int = 90) -> dict[str, Any]:
    settings = db.get_all_settings()
    activities = db.list_activities(days=max(days, 90), limit=400)
    wellness = db.list_wellness(days=max(days, 90))
    ftp = float(settings["athlete"].get("ftp", 265))

    pmc = compute_pmc_series(activities, wellness, days=days)
    readiness = compute_readiness(pmc, settings["athlete"])
    progression = compute_progression_levels(activities, ftp)
    commute_stats = compute_commute_analytics(activities, settings["commute_rules"])
    next_focus = recommend_next_focus(readiness, progression, commute_stats, pmc)
    planned = db.list_planned_workouts(
        start_date=(date.today() - timedelta(days=1)).isoformat(),
        end_date=(date.today() + timedelta(days=14)).isoformat(),
    )
    for pw in planned:
        pw["chart_steps"] = expand_segments_for_chart(pw["segments"], ftp)

    weekly_plan = build_weekly_plan(
        settings, readiness, progression, commute_stats, pmc, planned
    )
    all_acts_year = db.list_activities(days=365, limit=1000)
    ftp_intel = compute_ftp_intelligence(
        settings, all_acts_year, pmc, db.list_ftp_history(), weekly_plan=weekly_plan
    )
    commute_advisory = weekly_plan[0]["commute_advisory"] if weekly_plan else None
    # Prefer today's planned cycling workout if one exists in weekly_plan, else pick_recommended_workout
    today_bike = next(
        (s for s in (weekly_plan[0]["sessions"] if weekly_plan else []) if s["environment"] in ("indoor", "outdoor")),
        None,
    )
    recommended_workout = today_bike or pick_recommended_workout(next_focus["recommended_zone"], progression, ftp)
    context = build_coach_context(
        settings,
        activities,
        pmc,
        readiness,
        progression,
        commute_stats,
        next_focus,
        commute_advisory=commute_advisory,
        weekly_plan=weekly_plan,
        ftp_intelligence=ftp_intel,
    )
    return {
        "settings": settings,
        "activities": activities,
        "pmc": pmc,
        "readiness": readiness,
        "progression": progression,
        "commute_stats": commute_stats,
        "commute_advisory": commute_advisory,
        "next_focus": next_focus,
        "recommended_workout": recommended_workout,
        "planned_workouts": planned,
        "weekly_plan": weekly_plan,
        "ftp_intelligence": ftp_intel,
        "context": context,
    }


def _safe_settings_view(settings: dict[str, Any]) -> dict[str, Any]:
    """Return settings to the frontend without leaking raw API secrets/tokens."""
    safe = {
        "demo_mode": settings["demo_mode"],
        "athlete": settings["athlete"],
        "commute_rules": settings["commute_rules"],
        "intervals": {
            "athlete_id": settings["intervals"].get("athlete_id", ""),
            "has_api_key": bool(settings["intervals"].get("api_key")),
            "last_sync": settings["intervals"].get("last_sync"),
        },
        "garmin": {
            "enabled": settings["garmin"].get("enabled", False),
            "email": settings["garmin"].get("email", ""),
            "connected": settings["garmin"].get("connected", False),
            "last_sync": settings["garmin"].get("last_sync"),
        },
        "strava": {
            "client_id": settings["strava"].get("client_id", ""),
            "has_client_secret": bool(settings["strava"].get("client_secret")),
            "redirect_uri": settings["strava"].get("redirect_uri", ""),
            "auto_upload_non_commutes": settings["strava"].get("auto_upload_non_commutes", False),
            "connected": bool(settings["strava"].get("refresh_token")),
            "athlete_name": settings["strava"].get("athlete_name", ""),
        },
        "llm": {
            "base_url": settings["llm"].get("base_url", ""),
            "has_api_key": bool(settings["llm"].get("api_key")),
            "fast_model": settings["llm"].get("fast_model", ""),
            "coach_model": settings["llm"].get("coach_model", ""),
            "think_model": settings["llm"].get("think_model", ""),
            "timeout_seconds": settings["llm"].get("timeout_seconds", 120),
        },
        "notifications": {
            "enabled": bool(settings["notifications"].get("enabled", False)),
            "ha_url": settings["notifications"].get("ha_url", ""),
            "has_ha_token": bool(settings["notifications"].get("ha_token")),
            "ha_notify_service": settings["notifications"].get("ha_notify_service", "mobile_app_motorola_edge_60_pro"),
            "app_url": settings["notifications"].get("app_url", "http://192.168.1.163:8090"),
            "morning_enabled": bool(settings["notifications"].get("morning_enabled", True)),
            "morning_time": settings["notifications"].get("morning_time", "06:45"),
            "evening_enabled": bool(settings["notifications"].get("evening_enabled", True)),
            "evening_time": settings["notifications"].get("evening_time", "20:30"),
            "post_training_enabled": bool(settings["notifications"].get("post_training_enabled", True)),
            "post_commute_enabled": bool(settings["notifications"].get("post_commute_enabled", True)),
            "poll_interval_min": int(settings["notifications"].get("poll_interval_min", 15)),
            "garmin_poll_interval_min": int(settings["notifications"].get("garmin_poll_interval_min", 180)),
            "last_morning_date": settings["notifications"].get("last_morning_date"),
            "last_evening_date": settings["notifications"].get("last_evening_date"),
            "last_poll_at": settings["notifications"].get("last_poll_at"),
            "last_garmin_poll_at": settings["notifications"].get("last_garmin_poll_at"),
        },
    }
    return safe


# ---------- Pydantic Request Schemas ----------

class CheckInRequest(BaseModel):
    legs: int = Field(..., ge=1, le=5)
    energy: int = Field(..., ge=1, le=5)
    soreness: int = Field(..., ge=1, le=5)
    notes: str = ""


class HealthEventRequest(BaseModel):
    date_key: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    category: str = Field(..., min_length=2, max_length=64)
    detail: str = Field(default="", max_length=400)
    time_of_day: str = Field(default="", max_length=32)
    intensity: int | None = Field(default=None, ge=1, le=5)
    source: str = Field(default="coach_chat", max_length=40)


class BedroomClimateRequest(BaseModel):
    date_key: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    temp_avg_c: float | None = Field(default=None, ge=-10.0, le=50.0)
    temp_min_c: float | None = Field(default=None, ge=-10.0, le=50.0)
    temp_max_c: float | None = Field(default=None, ge=-10.0, le=50.0)
    humidity_avg_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    pm25_avg: float | None = Field(default=None, ge=0.0, le=1000.0)
    source: str = Field(default="home_assistant", max_length=40)


class NotificationRecordRequest(BaseModel):
    kind: str = Field(..., min_length=2, max_length=64)
    ref_key: str | None = Field(default=None, max_length=160)
    title: str = Field(..., min_length=1, max_length=200)
    message: str = Field(default="", max_length=4000)
    status: str = Field(default="sent", pattern="^(sent|failed|skipped)$")
    error: str | None = Field(default=None, max_length=500)


class CategoryOverrideRequest(BaseModel):
    category: str = Field(..., pattern="^(commute|commute_extended|training|zwift|recovery|strength|cross_training)$")


class ActivityMetadataRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    activity_type: str | None = Field(default=None, pattern="^(Ride|GravelRide|VirtualRide|MountainBikeRide|EBikeRide|WeightTraining|Walk|Hike|Run|TrailRun)$")
    sync_to_intervals: bool = True


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    deep_think: bool = False


class ScheduleWorkoutRequest(BaseModel):
    date_key: str
    template_id: str | None = None
    title: str | None = None
    zone_focus: str = "sweet_spot"
    description: str = ""
    segments: list[dict[str, Any]] | None = None
    push_to_intervals: bool = False


class AiWorkoutRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=600)


class FtpAcceptRequest(BaseModel):
    ftp_w: int = Field(..., ge=80, le=600)
    source: str = "ai_accepted"
    note: str = ""
    sync_to_intervals: bool = False


class IntervalsTestRequest(BaseModel):
    athlete_id: str
    api_key: str


class GarminLoginRequest(BaseModel):
    email: str
    password: str


class GarminMfaRequest(BaseModel):
    mfa_session_id: str
    mfa_code: str


class SettingsPatchRequest(BaseModel):
    athlete: dict[str, Any] | None = None
    commute_rules: dict[str, Any] | None = None
    intervals: dict[str, Any] | None = None
    strava: dict[str, Any] | None = None
    llm: dict[str, Any] | None = None
    notifications: dict[str, Any] | None = None


# ---------- Core Endpoints ----------

@app.get("/api/health")
def health() -> dict[str, Any]:
    acts = db.list_activities(days=365, limit=500)
    return {
        "ok": True,
        "demo_mode": db.get_setting("demo_mode"),
        "activity_count": len(acts),
        "today": date.today().isoformat(),
    }


@app.get("/api/dashboard")
def get_dashboard(days: int = Query(90, ge=14, le=365)) -> dict[str, Any]:
    state = _compute_full_state(days=days)
    latest_ride_date = state["context"]["recent_14_rides"][0]["date"] if state["context"]["recent_14_rides"] else "none"
    briefing_key = f"briefing:{state['context']['today']}:{latest_ride_date}:{state['readiness']['score']}"
    today_rides = [r for r in state["context"]["recent_14_rides"] if r["date"] == state["context"]["today"]]
    evening_key = f"evening_briefing:{state['context']['today']}:{len(today_rides)}:{sum(r['tss'] for r in today_rides)}"
    weekly_key = f"weekly_plan:{state['context']['today']}:{state['context']['current_form'].get('ctl_fitness')}"
    ftp_i = state["ftp_intelligence"]
    ftp_key = f"ftp_analysis:{state['context']['today']}:{ftp_i['set_ftp']}:{ftp_i['detected_ftp']}:{ftp_i['forecast_28d']}"

    return {
        "demo_mode": state["settings"]["demo_mode"],
        "athlete": state["settings"]["athlete"],
        "current_form": state["pmc"][-1] if state["pmc"] else None,
        "readiness": state["readiness"],
        "progression": state["progression"],
        "commute_stats": state["commute_stats"],
        "commute_advisory": state["commute_advisory"],
        "next_focus": state["next_focus"],
        "recommended_workout": state["recommended_workout"],
        "planned_workouts": state["planned_workouts"],
        "weekly_plan": state["weekly_plan"],
        "ftp_intelligence": ftp_i,
        "recent_activities": state["activities"][:8],
        "pmc": state["pmc"],
        "cached_briefing": db.get_cache(briefing_key),
        "cached_evening_briefing": db.get_cache(evening_key),
        "cached_weekly_plan": db.get_cache(weekly_key),
        "cached_ftp_analysis": db.get_cache(ftp_key),
    }


@app.get("/api/pmc")
def get_pmc_series_api(days: int = Query(90, ge=14, le=365)) -> dict[str, Any]:
    """Lightweight endpoint returning daily PMC + wellness series for up to 365 days."""
    activities = db.list_activities(days=max(days + 42, 90), limit=1500)
    wellness = db.list_wellness(days=max(days + 42, 90))
    pmc = compute_pmc_series(activities, wellness, days=days)
    return {"days": days, "pmc": pmc}


@app.post("/api/checkin")
def submit_checkin(req: CheckInRequest) -> dict[str, Any]:
    today_key = date.today().isoformat()
    db.upsert_wellness(
        {
            "date_key": today_key,
            "source": "checkin",
            "subjective_legs": req.legs,
            "subjective_energy": req.energy,
            "subjective_soreness": req.soreness,
            "notes": req.notes,
            "is_demo": 1 if db.get_setting("demo_mode") else 0,
        }
    )
    state = _compute_full_state(days=90)
    return {"ok": True, "readiness": state["readiness"]}


# ---------- Activities & Strava Commute Router ----------

@app.get("/api/activities")
def list_activities_api(
    days: int = Query(90, ge=7, le=730),
    category: str = Query("all"),
) -> dict[str, Any]:
    items = db.list_activities(days=days, category=category, limit=1000)
    return {"activities": items, "count": len(items)}


@app.get("/api/history")
def get_history_api(days: int = Query(90, ge=14, le=730)) -> dict[str, Any]:
    items = db.list_activities(days=days, category="all", limit=1500)
    weeks = max(4, min(52, int(round(days / 7.0))))
    return compute_history_analytics(items, weeks=weeks)


@app.get("/api/wellness")
def get_wellness_trends_api(days: int = Query(21, ge=7, le=180)) -> dict[str, Any]:
    """Return day-by-day Garmin/Intervals wellness metrics paired with daily ride load, health events, bedroom climate, and baselines."""
    wellness_rows = db.list_wellness(days=days)
    acts = db.list_activities(days=days, category="all", limit=500)
    events = db.list_health_events(days=days, limit=500)
    climate_rows = db.list_bedroom_climate(days=days)

    tss_by_day: dict[str, float] = {}
    rides_by_day: dict[str, list[str]] = {}
    for a in acts:
        dk = a.get("date_key")
        if not dk:
            continue
        tss_by_day[dk] = round(tss_by_day.get(dk, 0.0) + float(a.get("tss") or 0.0), 1)
        label = f"{a.get('name') or 'Ride'} ({round(float(a.get('tss') or 0))} TSS)"
        rides_by_day.setdefault(dk, []).append(label)

    events_by_day: dict[str, list[dict[str, Any]]] = {}
    for ev in events:
        events_by_day.setdefault(ev["date_key"], []).append(
            {
                "id": ev["id"],
                "category": ev["category"],
                "detail": ev.get("detail", ""),
                "time_of_day": ev.get("time_of_day", ""),
                "intensity": ev.get("intensity"),
            }
        )

    climate_by_day = {c["date_key"]: c for c in climate_rows}

    series: list[dict[str, Any]] = []
    for w in wellness_rows:
        dk = w["date_key"]
        sleep_h = round(w["sleep_secs"] / 3600.0, 2) if w.get("sleep_secs") else None
        entry: dict[str, Any] = {
            "date": dk,
            "hrv": w.get("hrv"),
            "resting_hr": w.get("resting_hr"),
            "sleep_hours": sleep_h,
            "sleep_score": w.get("sleep_score"),
            "body_battery": w.get("body_battery"),
            "stress": w.get("stress"),
            "readiness_garmin": w.get("readiness_garmin"),
            "weight_kg": w.get("weight_kg"),
            "steps": w.get("steps"),
            "active_kcal": w.get("active_kcal"),
            "floors_ascended": w.get("floors_ascended"),
            "active_mins": w.get("active_mins"),
            "respiration_avg": w.get("respiration_avg"),
            "daily_tss": tss_by_day.get(dk, 0.0),
        }
        if rides_by_day.get(dk):
            entry["rides"] = rides_by_day[dk]
        if events_by_day.get(dk):
            entry["health_events"] = events_by_day[dk]
        if dk in climate_by_day:
            c = climate_by_day[dk]
            entry["bedroom_climate"] = {
                "temp_avg_c": c.get("temp_avg_c"),
                "temp_min_c": c.get("temp_min_c"),
                "temp_max_c": c.get("temp_max_c"),
                "humidity_avg_pct": c.get("humidity_avg_pct"),
                "pm25_avg": c.get("pm25_avg"),
            }
        if any(w.get(k) is not None for k in ("subjective_legs", "subjective_energy", "subjective_soreness")):
            entry["checkin"] = {
                "legs": w.get("subjective_legs"),
                "energy": w.get("subjective_energy"),
                "soreness": w.get("subjective_soreness"),
            }
        if w.get("notes"):
            entry["notes"] = w["notes"]
        series.append(entry)

    def _avg(rows: list[dict[str, Any]], key: str) -> float | None:
        vals = [float(r[key]) for r in rows if r.get(key) is not None]
        return round(sum(vals) / len(vals), 1) if vals else None

    recent_7 = series[-7:]
    prior = series[:-7]
    metrics = (
        "hrv",
        "resting_hr",
        "sleep_hours",
        "sleep_score",
        "stress",
        "body_battery",
        "steps",
        "active_kcal",
        "floors_ascended",
        "active_mins",
        "respiration_avg",
    )
    summary = {
        "days_with_data": len(series),
        "health_events_count": len(events),
        "bedroom_climate_nights": len(climate_rows),
        "window_avg": {m: _avg(series, m) for m in metrics},
        "last_7d_avg": {m: _avg(recent_7, m) for m in metrics},
        "prior_avg": {m: _avg(prior, m) for m in metrics} if prior else {},
    }
    return {"days": days, "summary": summary, "daily": series}


@app.get("/api/wellness/correlations")
def get_wellness_correlations_api(days: int = Query(90, ge=14, le=365)) -> dict[str, Any]:
    """Compute deterministic next-morning HRV/RHR/Sleep correlations for logged events, training load, and bedroom climate."""
    wellness_rows = db.list_wellness(days=days)
    acts = db.list_activities(days=days + 1, category="all", limit=1000)
    events = db.list_health_events(days=days + 1, limit=1000)
    climate_rows = db.list_bedroom_climate(days=days)
    return compute_health_correlations(
        wellness_rows=wellness_rows,
        activities=acts,
        health_events=events,
        bedroom_climate_rows=climate_rows,
        days=days,
    )


@app.post("/api/health-events")
def add_health_event_api(req: HealthEventRequest) -> dict[str, Any]:
    dk = req.date_key or date.today().isoformat()
    try:
        date.fromisoformat(dk)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid date_key; use YYYY-MM-DD.") from exc
    event = db.add_health_event(
        date_key=dk,
        category=req.category,
        detail=req.detail,
        time_of_day=req.time_of_day,
        intensity=req.intensity,
        source=req.source,
    )
    return {"ok": True, "event": event}


@app.get("/api/health-events")
def list_health_events_api(
    days: int = Query(90, ge=1, le=365),
    category: str | None = Query(None),
) -> dict[str, Any]:
    events = db.list_health_events(days=days, category=category)
    return {"days": days, "count": len(events), "events": events}


@app.delete("/api/health-events/{event_id}")
def delete_health_event_api(event_id: int) -> dict[str, Any]:
    deleted = db.delete_health_event(event_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Health event not found")
    return {"ok": True, "deleted": event_id}


@app.post("/api/bedroom-climate")
def upsert_bedroom_climate_api(req: BedroomClimateRequest) -> dict[str, Any]:
    try:
        date.fromisoformat(req.date_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid date_key; use YYYY-MM-DD.") from exc
    row = db.upsert_bedroom_climate(req.model_dump())
    return {"ok": True, "bedroom_climate": row}


@app.get("/api/bedroom-climate")
def list_bedroom_climate_api(days: int = Query(30, ge=1, le=365)) -> dict[str, Any]:
    rows = db.list_bedroom_climate(days=days)
    return {"days": days, "count": len(rows), "nights": rows}


# IMPORTANT: Register specific /api/activities/{activity_id:path}/... subroutes BEFORE the catch-all GET /{activity_id:path}

@app.get("/api/activities/{activity_id:path}/fit")
async def download_activity_fit_api(
    activity_id: str,
    decompress: bool = Query(False),
) -> Response:
    """Download the original .fit / .fit.gz file (cached locally or pulled on demand from Intervals.icu)."""
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    if act.get("is_demo"):
        raise HTTPException(status_code=400, detail="Demo activities do not have original .FIT files.")

    fit_path = Path(act["fit_cached_path"]) if act.get("fit_cached_path") else None
    if not fit_path or not fit_path.exists():
        icu_key = db.get_setting("intervals").get("api_key")
        if not icu_key or not act.get("external_id"):
            raise HTTPException(status_code=400, detail="Intervals.icu API key required to download original .FIT file.")
        try:
            fit_path = await download_intervals_fit(icu_key, act["external_id"])
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Could not download .FIT from Intervals.icu: {exc}") from exc
        with db.connect() as conn:
            conn.execute("UPDATE activities SET fit_cached_path = ? WHERE id = ?", (str(fit_path), activity_id))

    safe_name = "".join(c if (c.isalnum() or c in "-_") else "_" for c in (act["name"] or "ride")).strip("_")[:48]
    raw_bytes = fit_path.read_bytes()
    is_gz = raw_bytes[:2] == b"\x1f\x8b" or fit_path.name.endswith(".gz")
    if decompress and is_gz:
        data = gzip.decompress(raw_bytes)
        dl_name = f"{act['date_key']}_{safe_name or 'ride'}.fit"
        return Response(
            content=data,
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{dl_name}"'},
        )
    ext = ".fit.gz" if is_gz else ".fit"
    dl_name = f"{act['date_key']}_{safe_name or 'ride'}{ext}"
    return FileResponse(str(fit_path), media_type="application/octet-stream", filename=dl_name)


@app.patch("/api/activities/{activity_id:path}/metadata")
async def update_activity_metadata_api(activity_id: str, req: ActivityMetadataRequest) -> dict[str, Any]:
    """Edit activity name and/or sport type (e.g. GravelRide -> Ride) locally and optionally on Intervals.icu."""
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")

    new_name = req.name.strip() if req.name else act["name"]
    new_type = req.activity_type or act["activity_type"]

    synced_icu = False
    icu_note = None
    if req.sync_to_intervals and not act.get("is_demo") and act.get("external_id"):
        icu_key = db.get_setting("intervals").get("api_key")
        if icu_key:
            try:
                await update_intervals_activity(
                    icu_key, act["external_id"], name=new_name, activity_type=new_type
                )
                synced_icu = True
            except Exception as exc:
                icu_note = f"Updated locally, but Intervals.icu update failed: {exc}"

    with db.connect() as conn:
        conn.execute(
            "UPDATE activities SET name = ?, activity_type = ? WHERE id = ?",
            (new_name, new_type, activity_id),
        )
    updated = db.get_activity(activity_id)
    return {"ok": True, "activity": updated, "synced_to_intervals": synced_icu, "note": icu_note}


@app.patch("/api/activities/{activity_id:path}/category")
def override_activity_category(activity_id: str, req: CategoryOverrideRequest) -> dict[str, Any]:
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")

    new_strava = act["strava_status"]
    if new_strava not in ("uploaded", "already_on_strava"):
        if req.category == "commute":
            new_strava = "not_eligible"
        else:
            auto = bool(db.get_setting("strava").get("auto_upload_non_commutes"))
            new_strava = "queued" if auto else "pending_review"

    with db.connect() as conn:
        conn.execute(
            """
            UPDATE activities
            SET category = ?, category_override = 1,
                classification_reason = ?, strava_status = ?
            WHERE id = ?
            """,
            (req.category, f"Manual override → {req.category}", new_strava, activity_id),
        )
    return db.get_activity(activity_id)  # type: ignore[return-value]


@app.post("/api/activities/reclassify")
def reclassify_all_activities() -> dict[str, Any]:
    settings = db.get_all_settings()
    rules = settings["commute_rules"]
    athlete = settings["athlete"]
    auto = bool(settings["strava"].get("auto_upload_non_commutes"))
    acts = db.list_activities(days=365, limit=1000)
    updated = 0
    with db.connect() as conn:
        for a in acts:
            if a.get("category_override"):
                continue
            cls = classify_activity(a, rules, athlete, auto_upload_non_commutes=auto)
            next_strava = (
                a["strava_status"]
                if a["strava_status"] in ("uploaded", "already_on_strava", "skipped")
                else cls.default_strava_status
            )
            conn.execute(
                """
                UPDATE activities
                SET category = ?, category_auto = ?, classification_reason = ?,
                    classification_confidence = ?, strava_status = ?
                WHERE id = ?
                """,
                (cls.category, cls.category, cls.reason, cls.confidence, next_strava, a["id"]),
            )
            updated += 1
    return {"ok": True, "reclassified": updated}


@app.post("/api/activities/{activity_id:path}/strava/upload")
async def strava_upload_api(activity_id: str, force: bool = Query(False)) -> dict[str, Any]:
    try:
        return await upload_activity_to_strava(db, activity_id, force=force)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Strava upload failed: {exc}") from exc


@app.post("/api/activities/{activity_id:path}/strava/skip")
def strava_skip_api(activity_id: str) -> dict[str, Any]:
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    with db.connect() as conn:
        conn.execute("UPDATE activities SET strava_status = 'skipped' WHERE id = ?", (activity_id,))
    return {"ok": True, "id": activity_id, "strava_status": "skipped"}


@app.post("/api/activities/{activity_id:path}/strava/mark-uploaded")
def strava_mark_uploaded_api(activity_id: str) -> dict[str, Any]:
    """Mark an activity as uploaded after manual .FIT upload on Strava (free-tier workflow)."""
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    with db.connect() as conn:
        conn.execute(
            "UPDATE activities SET strava_status = 'uploaded', strava_error = NULL WHERE id = ?",
            (activity_id,),
        )
    return {"ok": True, "id": activity_id, "strava_status": "uploaded"}


@app.post("/api/activities/{activity_id:path}/debrief")
async def activity_debrief_api(activity_id: str, force: bool = Query(False)) -> dict[str, Any]:
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    state = _compute_full_state(days=90)
    try:
        return await generate_activity_debrief(db, act, state["context"], force=force)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM debrief failed: {exc}") from exc


@app.get("/api/activities/{activity_id:path}")
def get_activity_api(activity_id: str) -> dict[str, Any]:
    act = db.get_activity(activity_id)
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    return act


# ---------- Workouts & TrainerRoad-Style Library ----------

@app.get("/api/workouts/library")
def get_workout_library() -> dict[str, Any]:
    ftp = float(db.get_setting("athlete").get("ftp", 265))
    return {"ftp": ftp, "workouts": [serialize_template(t, ftp) for t in WORKOUT_LIBRARY]}


@app.get("/api/workouts/planned")
def get_planned_workouts() -> dict[str, Any]:
    ftp = float(db.get_setting("athlete").get("ftp", 265))
    items = db.list_planned_workouts()
    for w in items:
        w["chart_steps"] = expand_segments_for_chart(w["segments"], ftp)
    return {"workouts": items}


@app.post("/api/workouts/schedule")
async def schedule_workout_api(req: ScheduleWorkoutRequest) -> dict[str, Any]:
    ftp = float(db.get_setting("athlete").get("ftp", 265))
    if req.template_id:
        tpl = next((t for t in WORKOUT_LIBRARY if t.id == req.template_id), None)
        if not tpl:
            raise HTTPException(status_code=404, detail="Workout template not found")
        title = req.title or tpl.title
        zone_focus = tpl.zone_focus
        description = req.description or tpl.description
        segments = tpl.segments
        duration_min = tpl.duration_min
        if_val = tpl.intensity_factor
        tss = float(tpl.target_tss)
        source = "library"
    else:
        if not req.segments:
            raise HTTPException(status_code=400, detail="Either template_id or segments is required")
        segments, duration_min, if_val, tss = validate_custom_segments(req.segments)
        title = req.title or "Custom Structured Session"
        zone_focus = req.zone_focus
        description = req.description
        source = "ai_coach"

    intervals_text = to_intervals_workout_text(title, description, segments)
    wid = f"plan-{uuid.uuid4().hex[:10]}"
    event_id = None
    push_note = None

    if req.push_to_intervals:
        icu = db.get_setting("intervals")
        if icu.get("athlete_id") and icu.get("api_key"):
            ev = await push_workout_to_intervals(
                icu["athlete_id"], icu["api_key"], req.date_key, title, description, intervals_text
            )
            event_id = str(ev.get("id") or "")
        else:
            push_note = "Saved locally (connect Intervals.icu in Settings to sync to Garmin/Zwift)."

    record = {
        "id": wid,
        "date_key": req.date_key,
        "title": title,
        "zone_focus": zone_focus,
        "duration_min": duration_min,
        "target_tss": tss,
        "intensity_factor": if_val,
        "description": description,
        "intervals_text": intervals_text,
        "segments": segments,
        "source": source,
        "intervals_event_id": event_id,
    }
    db.save_planned_workout(record)
    record["chart_steps"] = expand_segments_for_chart(segments, ftp)
    return {"ok": True, "workout": record, "note": push_note}


@app.delete("/api/workouts/planned/{workout_id}")
def delete_planned_workout_api(workout_id: str) -> dict[str, Any]:
    with db.connect() as conn:
        conn.execute("DELETE FROM planned_workouts WHERE id = ?", (workout_id,))
    return {"ok": True, "deleted": workout_id}


@app.delete("/api/workouts/planned/date/{date_key}")
def reset_planned_day_api(date_key: str) -> dict[str, Any]:
    with db.connect() as conn:
        conn.execute("DELETE FROM planned_workouts WHERE date_key = ?", (date_key,))
    return {"ok": True, "reset_date": date_key}


@app.post("/api/workouts/ai-generate")
async def ai_generate_workout_api(req: AiWorkoutRequest) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        workout = await generate_ai_workout(db, req.prompt, state["context"])
        return {"ok": True, "workout": workout}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI workout generation failed: {exc}") from exc


@app.post("/api/workouts/{workout_id}/push-intervals")
async def push_planned_workout_api(workout_id: str, date_key: str | None = Query(None)) -> dict[str, Any]:
    icu = db.get_setting("intervals")
    if not icu.get("athlete_id") or not icu.get("api_key"):
        raise HTTPException(status_code=400, detail="Configure Intervals.icu Athlete ID & API Key in Settings first.")

    pw = db.get_planned_workout(workout_id)
    if pw:
        dk = date_key or pw["date_key"]
        ev = await push_workout_to_intervals(
            icu["athlete_id"], icu["api_key"], dk, pw["title"], pw["description"], pw["intervals_text"]
        )
        with db.connect() as conn:
            conn.execute(
                "UPDATE planned_workouts SET intervals_event_id = ? WHERE id = ?",
                (str(ev.get("id") or ""), workout_id),
            )
        return {"ok": True, "intervals_event_id": ev.get("id")}

    tpl = next((t for t in WORKOUT_LIBRARY if t.id == workout_id), None)
    if not tpl:
        raise HTTPException(status_code=404, detail="Workout not found")
    dk = date_key or date.today().isoformat()
    intervals_text = to_intervals_workout_text(tpl.title, tpl.description, tpl.segments)
    ev = await push_workout_to_intervals(
        icu["athlete_id"], icu["api_key"], dk, tpl.title, tpl.description, intervals_text
    )
    return {"ok": True, "intervals_event_id": ev.get("id")}


@app.get("/api/workouts/{workout_id}/zwo")
def download_zwo_api(workout_id: str) -> PlainTextResponse:
    pw = db.get_planned_workout(workout_id)
    if pw:
        xml = to_zwo_xml(pw["title"], pw["description"], pw["segments"])
        fname = f"{pw['title'].lower().replace(' ', '_')}.zwo"
        return PlainTextResponse(
            xml,
            media_type="application/xml",
            headers={"Content-Disposition": f'attachment; filename="{fname}"'},
        )
    tpl = next((t for t in WORKOUT_LIBRARY if t.id == workout_id), None)
    if not tpl:
        raise HTTPException(status_code=404, detail="Workout not found")
    xml = to_zwo_xml(tpl.title, tpl.description, tpl.segments)
    fname = f"{tpl.id}.zwo"
    return PlainTextResponse(
        xml,
        media_type="application/xml",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# ---------- AI Coach Endpoints ----------

@app.get("/api/llm/health")
async def llm_health_api() -> dict[str, Any]:
    return await check_llm_health(db)


@app.post("/api/coach/briefing")
async def coach_briefing_api(force: bool = Query(False)) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        return await get_or_generate_morning_briefing(db, state["context"], force=force)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM briefing failed: {exc}") from exc


@app.post("/api/coach/evening-briefing")
async def coach_evening_briefing_api(force: bool = Query(False)) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        return await get_or_generate_evening_briefing(db, state["context"], force=force)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM evening briefing failed: {exc}") from exc


@app.get("/api/notifications/log")
def get_notifications_log() -> dict[str, Any]:
    return {"notifications": db.list_notifications(limit=25)}


@app.get("/api/notifications/sent")
def get_sent_notifications_api(
    kind: str = Query(..., min_length=2, max_length=64),
    ref_key: str | None = Query(None),
) -> dict[str, Any]:
    if ref_key:
        return {"kind": kind, "ref_key": ref_key, "sent": db.has_notification_ref(kind, ref_key)}
    refs = db.list_sent_notification_refs(kind)
    return {"kind": kind, "count": len(refs), "ref_keys": refs}


@app.post("/api/notifications/record")
def record_notification_api(req: NotificationRecordRequest) -> dict[str, Any]:
    entry = db.log_notification(
        kind=req.kind,
        title=req.title,
        message=req.message,
        ref_key=req.ref_key,
        status=req.status,
        error=req.error,
    )
    return {"ok": True, "entry": entry}


@app.post("/api/notifications/test")
async def test_notification_api() -> dict[str, Any]:
    try:
        return await send_ha_push(
            db,
            kind="test",
            title="🚴 VeloCoach AI Connected",
            message="Push notifications via Home Assistant are live! Morning, Evening & Post-Ride alerts will land here.",
            tab="today",
            force=True,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/notifications/trigger/{kind}")
async def trigger_notification_job_api(kind: str, send_push: bool = Query(True)) -> dict[str, Any]:
    try:
        if kind == "morning":
            return await run_morning_briefing_job(db, _compute_full_state, send_push=send_push, force=True)
        if kind == "evening":
            return await run_evening_briefing_job(db, _compute_full_state, send_push=send_push, force=True)
        if kind == "poll":
            return await run_activity_poll_job(db, _compute_full_state, send_push=send_push)
        raise HTTPException(status_code=400, detail="Unknown trigger kind; use morning, evening, or poll.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/coach/weekly-plan")
async def coach_weekly_plan_api(force: bool = Query(False)) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        return await get_or_generate_weekly_plan(db, state["context"], force=force)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM weekly plan failed: {exc}") from exc


@app.post("/api/ftp/accept")
async def accept_ftp_api(req: FtpAcceptRequest) -> dict[str, Any]:
    db.update_setting("athlete", {"ftp": req.ftp_w})
    entry = db.add_ftp_entry(
        date.today().isoformat(),
        req.ftp_w,
        source=req.source,
        note=req.note or f"Accepted {req.ftp_w} W in VeloCoach",
    )
    synced_icu = False
    icu_note = None
    if req.sync_to_intervals:
        icu = db.get_setting("intervals")
        if icu.get("athlete_id") and icu.get("api_key"):
            try:
                await update_intervals_ftp(icu["athlete_id"], icu["api_key"], req.ftp_w)
                synced_icu = True
            except Exception as exc:
                icu_note = f"Saved locally, but Intervals.icu FTP update failed: {exc}"
        else:
            icu_note = "Saved locally (Intervals.icu not configured)."
    state = _compute_full_state(days=90)
    return {
        "ok": True,
        "entry": entry,
        "synced_to_intervals": synced_icu,
        "note": icu_note,
        "ftp_intelligence": state["ftp_intelligence"],
    }


@app.post("/api/ftp/ai-analysis")
async def ftp_ai_analysis_api(force: bool = Query(False)) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        return await generate_ftp_analysis(db, state["ftp_intelligence"], state["context"], force=force)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI FTP analysis failed: {exc}") from exc


@app.get("/api/coach/chat")
def get_chat_history() -> dict[str, Any]:
    return {"messages": db.list_chat_messages(limit=60)}


@app.post("/api/coach/chat")
async def post_chat_message(req: ChatRequest) -> dict[str, Any]:
    state = _compute_full_state(days=90)
    try:
        reply = await chat_with_coach(db, req.message, state["context"], deep_think=req.deep_think)
        return {"ok": True, "reply": reply}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Coach chat failed: {exc}") from exc


@app.delete("/api/coach/chat")
def delete_chat_history() -> dict[str, Any]:
    db.clear_chat()
    return {"ok": True}


# ---------- Settings & Integrations ----------

@app.get("/api/settings")
def get_settings_api() -> dict[str, Any]:
    return _safe_settings_view(db.get_all_settings())


@app.patch("/api/settings")
def patch_settings_api(req: SettingsPatchRequest) -> dict[str, Any]:
    for section in ("athlete", "commute_rules", "intervals", "strava", "llm", "notifications"):
        patch = getattr(req, section)
        if patch is not None:
            # Never overwrite stored secret with blank string if user left masked field empty
            cleaned = dict(patch)
            for secret_k in ("api_key", "client_secret", "ha_token"):
                if secret_k in cleaned and cleaned[secret_k] == "":
                    cleaned.pop(secret_k)
            db.update_setting(section, cleaned)
    return _safe_settings_view(db.get_all_settings())


@app.post("/api/sync/intervals/test")
async def test_intervals_api(req: IntervalsTestRequest) -> dict[str, Any]:
    try:
        return await test_intervals_connection(req.athlete_id.strip(), req.api_key.strip())
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Intervals.icu connection failed: {exc}") from exc


@app.post("/api/sync/intervals")
async def run_intervals_sync(days: int = Query(90, ge=7, le=730)) -> dict[str, Any]:
    try:
        return await sync_intervals(db, days=days)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Intervals.icu sync failed: {exc}") from exc


@app.post("/api/sync/garmin/login")
async def garmin_login_api(req: GarminLoginRequest) -> dict[str, Any]:
    try:
        return await login_garmin(db, req.email.strip(), req.password)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Garmin login failed: {exc}") from exc


@app.post("/api/sync/garmin/mfa")
async def garmin_mfa_api(req: GarminMfaRequest) -> dict[str, Any]:
    try:
        return await complete_garmin_mfa(db, req.mfa_session_id.strip(), req.mfa_code.strip())
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Garmin MFA verification failed: {exc}") from exc


@app.post("/api/sync/garmin")
async def garmin_sync_api(days: int = Query(21, ge=1, le=90)) -> dict[str, Any]:
    try:
        return await sync_garmin_wellness(db, days=days)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Garmin sync failed: {exc}") from exc


@app.get("/api/strava/auth-url")
def strava_auth_url_api() -> dict[str, Any]:
    try:
        return {"url": get_strava_auth_url(db)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/strava/callback")
async def strava_callback_api(code: str | None = None, error: str | None = None) -> Any:
    if error or not code:
        return RedirectResponse(url="/?tab=settings&strava=error")
    try:
        await exchange_strava_code(db, code)
        return RedirectResponse(url="/?tab=settings&strava=connected")
    except Exception as exc:
        return HTMLResponse(f"<h3>Strava OAuth failed: {exc}</h3><a href='/'>Return to VeloCoach</a>", status_code=400)


@app.post("/api/demo/seed")
def seed_demo_api() -> dict[str, Any]:
    db.clear_demo_data()
    return seed_demo_data(db, days=90)


@app.post("/api/demo/clear")
def clear_demo_api() -> dict[str, Any]:
    db.clear_demo_data()
    db.update_setting("demo_mode", False)
    return {"ok": True}


# ---------- Static SPA Serving (Frontend Dist) ----------

FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str) -> Any:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            headers = {"Cache-Control": "no-cache"} if full_path in ("sw.js", "manifest.webmanifest") else {}
            return FileResponse(str(candidate), headers=headers)
        return FileResponse(str(index_file), headers={"Cache-Control": "no-cache"})
    return HTMLResponse(
        "<h2>VeloCoach AI Backend Running</h2><p>Build the frontend with <code>npm --prefix frontend run build</code>.</p>"
    )
