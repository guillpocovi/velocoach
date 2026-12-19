from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, timedelta
from typing import Any, Callable

from .db import Database, now_iso
from .garmin_client import sync_garmin_wellness
from .intervals_client import sync_intervals
from .llm_coach import (
    generate_activity_debrief,
    get_or_generate_evening_briefing,
    get_or_generate_morning_briefing,
)
from .notifier import send_ha_push, strip_markdown_for_push
from .strava_client import upload_activity_to_strava

logger = logging.getLogger("velocoach.scheduler")


async def _safe_sync_latest(
    db: Database,
    icu_days: int = 7,
    garmin_days: int = 3,
    include_garmin: bool = True,
) -> None:
    settings = db.get_all_settings()
    icu = settings["intervals"]
    if icu.get("athlete_id") and icu.get("api_key"):
        try:
            await sync_intervals(db, days=icu_days)
        except Exception as exc:
            logger.warning("Background Intervals.icu sync failed: %s", exc)
    garmin = settings["garmin"]
    if include_garmin and garmin.get("connected"):
        try:
            await sync_garmin_wellness(db, days=garmin_days)
            db.update_setting("notifications", {"last_garmin_poll_at": now_iso()})
        except Exception as exc:
            logger.warning("Background Garmin wellness sync failed: %s", exc)


async def run_morning_briefing_job(
    db: Database,
    compute_state: Callable[[int], dict[str, Any]],
    *,
    send_push: bool = True,
    force: bool = False,
) -> dict[str, Any]:
    await _safe_sync_latest(db, icu_days=14, garmin_days=5)
    state = compute_state(90)
    briefing = await get_or_generate_morning_briefing(db, state["context"], force=force)
    today_str = date.today().isoformat()

    push_res = None
    if send_push:
        r = state["readiness"]
        adv = state.get("commute_advisory") or {}
        rec = state.get("recommended_workout") or {}
        headline = f"Readiness {r['score']}/100 ({r['label']})"
        commute_part = f"Commute: {adv.get('headline', 'Check app')}" if adv.get("is_commute_day") else "No commute"
        workout_part = f"Focus: {rec.get('title', 'Endurance')}"
        snippet = strip_markdown_for_push(briefing["content"], max_len=190)
        msg = f"{headline} · {commute_part} · {workout_part}\n{snippet}"
        push_res = await send_ha_push(
            db,
            kind="morning",
            title="🚴 VeloCoach Morning Briefing",
            message=msg,
            tab="today",
            ref_key=today_str,
            force=force,
        )
    db.update_setting("notifications", {"last_morning_date": today_str})
    return {"ok": True, "briefing": briefing, "push": push_res}


async def run_evening_briefing_job(
    db: Database,
    compute_state: Callable[[int], dict[str, Any]],
    *,
    send_push: bool = True,
    force: bool = False,
) -> dict[str, Any]:
    await _safe_sync_latest(db, icu_days=7, garmin_days=2)
    state = compute_state(90)
    briefing = await get_or_generate_evening_briefing(db, state["context"], force=force)
    today_str = date.today().isoformat()

    push_res = None
    if send_push:
        tomorrow = state["weekly_plan"][1] if len(state.get("weekly_plan") or []) > 1 else None
        tmrw_sessions = ", ".join(s["title"] for s in (tomorrow["sessions"] if tomorrow else [])) or "Rest / Commute"
        snippet = strip_markdown_for_push(briefing["content"], max_len=200)
        msg = f"Tomorrow: {tmrw_sessions}\n{snippet}"
        push_res = await send_ha_push(
            db,
            kind="evening",
            title="🌙 VeloCoach Evening Prep",
            message=msg,
            tab="today",
            ref_key=today_str,
            force=force,
        )
    db.update_setting("notifications", {"last_evening_date": today_str})
    return {"ok": True, "briefing": briefing, "push": push_res}


async def run_activity_poll_job(
    db: Database,
    compute_state: Callable[[int], dict[str, Any]],
    *,
    send_push: bool = True,
) -> dict[str, Any]:
    settings = db.get_all_settings()
    icu = settings["intervals"]
    if not (icu.get("athlete_id") and icu.get("api_key")):
        return {"ok": True, "skipped": True, "reason": "Intervals.icu not configured", "new_activities": 0}

    before_ids = {a["id"] for a in db.list_activities(days=14, limit=200)}
    # Only poll Intervals.icu on the 15-min loop; Direct Garmin health sync runs on its own slower cadence (3h)
    await _safe_sync_latest(db, icu_days=7, garmin_days=2, include_garmin=False)
    db.update_setting("notifications", {"last_poll_at": now_iso()})

    recent = db.list_activities(days=3, limit=50)
    cutoff = (date.today() - timedelta(days=1)).isoformat()
    new_acts = [a for a in recent if a["id"] not in before_ids and a["date_key"] >= cutoff and not a.get("is_demo")]

    if not new_acts:
        return {"ok": True, "new_activities": 0, "notified": 0}

    notif_cfg = db.get_setting("notifications")
    strava_cfg = db.get_setting("strava")
    auto_strava = bool(strava_cfg.get("auto_upload_non_commutes")) and bool(strava_cfg.get("refresh_token"))
    state = compute_state(90)
    notified = 0

    for act in new_acts:
        # 1. Auto-upload non-commute to Strava if enabled
        if auto_strava and act["strava_status"] == "queued":
            try:
                await upload_activity_to_strava(db, act["id"], force=False)
                act = db.get_activity(act["id"]) or act
            except Exception as exc:
                logger.warning("Auto Strava upload failed for %s: %s", act["id"], exc)

        # 2. Generate AI Post-Ride Debrief (4B for commutes, 35B for training/Zwift)
        debrief_text = ""
        try:
            debrief = await generate_activity_debrief(db, act, state["context"], force=False)
            debrief_text = strip_markdown_for_push(debrief["content"], max_len=190)
        except Exception as exc:
            logger.warning("Post-ride debrief failed for %s: %s", act["id"], exc)

        if not send_push:
            continue

        is_commute = act["category"] == "commute"
        if is_commute and not notif_cfg.get("post_commute_enabled", True):
            continue
        if not is_commute and not notif_cfg.get("post_training_enabled", True):
            continue

        dur_min = int(round((act.get("moving_time_s") or 0) / 60))
        km = round((act.get("distance_m") or 0) / 1000.0, 1)
        np_part = f" · {round(act['normalized_watts'])}W" if act.get("normalized_watts") else ""
        tss_part = f" · {round(act['tss'])} TSS" if act.get("tss") else ""
        strava_note = (
            "Kept off Strava"
            if act["strava_status"] == "not_eligible"
            else ("Uploaded to Strava" if act["strava_status"] == "uploaded" else act["strava_status"].replace("_", " "))
        )
        title = (
            f"🚲 Commute: {dur_min}m ({km} km)"
            if is_commute
            else f"✅ Post-Ride: {act['name'][:42]}"
        )
        msg = f"{km} km · {dur_min}m{np_part}{tss_part} ({strava_note})"
        if debrief_text:
            msg = f"{msg}\n{debrief_text}"

        try:
            res = await send_ha_push(
                db,
                kind="post_activity",
                title=title,
                message=msg,
                tab="activities",
                ref_key=act["id"],
            )
            if res.get("ok") and not res.get("skipped"):
                notified += 1
        except Exception as exc:
            logger.warning("Post-activity HA push failed for %s: %s", act["id"], exc)

    return {"ok": True, "new_activities": len(new_acts), "notified": notified}


async def scheduler_loop(db: Database, compute_state: Callable[[int], dict[str, Any]]) -> None:
    """Lightweight in-process scheduler checking morning/evening briefings and periodic activity polling."""
    last_poll_epoch = 0.0
    last_garmin_epoch = 0.0
    # Wait briefly after server startup before first tick
    await asyncio.sleep(15)
    while True:
        try:
            cfg = db.get_setting("notifications")
            if cfg.get("enabled"):
                now_local = datetime.now()
                today_str = now_local.date().isoformat()
                hhmm = now_local.strftime("%H:%M")

                # 1. Morning Briefing trigger (fires once per day at or shortly after morning_time, within 2h window)
                m_time = cfg.get("morning_time") or "06:45"
                if (
                    cfg.get("morning_enabled", True)
                    and cfg.get("last_morning_date") != today_str
                    and m_time <= hhmm <= _add_hours(m_time, 2)
                ):
                    logger.info("Running scheduled Morning Briefing...")
                    await run_morning_briefing_job(db, compute_state, send_push=True, force=False)
                    last_garmin_epoch = now_local.timestamp()

                # 2. Evening Briefing trigger
                e_time = cfg.get("evening_time") or "20:30"
                if (
                    cfg.get("evening_enabled", True)
                    and cfg.get("last_evening_date") != today_str
                    and e_time <= hhmm <= _add_hours(e_time, 2)
                ):
                    logger.info("Running scheduled Evening Briefing...")
                    await run_evening_briefing_job(db, compute_state, send_push=True, force=False)
                    last_garmin_epoch = now_local.timestamp()

                # 3. Periodic Intervals.icu Activity Poll (every 15m default — fast post-ride debriefs)
                poll_min = max(5, int(cfg.get("poll_interval_min") or 15))
                now_ts = now_local.timestamp()
                if now_ts - last_poll_epoch >= poll_min * 60:
                    last_poll_epoch = now_ts
                    await run_activity_poll_job(db, compute_state, send_push=True)

                # 4. Slower Direct Garmin Health Poll (every 180m / 3h default — avoids Garmin 429 rate limits)
                garmin_min = max(30, int(cfg.get("garmin_poll_interval_min") or 180))
                if now_ts - last_garmin_epoch >= garmin_min * 60:
                    last_garmin_epoch = now_ts
                    if db.get_setting("garmin").get("connected"):
                        try:
                            await sync_garmin_wellness(db, days=2)
                            db.update_setting("notifications", {"last_garmin_poll_at": now_iso()})
                        except Exception as exc:
                            logger.warning("Scheduled Garmin health sync failed: %s", exc)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.exception("Scheduler tick error: %s", exc)
        await asyncio.sleep(60)


def _add_hours(hhmm: str, hours: int) -> str:
    try:
        h, m = [int(x) for x in hhmm.split(":")]
        nh = min(23, h + hours)
        return f"{nh:02d}:{m:02d}"
    except Exception:
        return "23:59"
