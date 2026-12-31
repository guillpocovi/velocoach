from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta
from statistics import mean, pstdev
from typing import Any


from .workouts import WORKOUT_LIBRARY, pick_recommended_workout, serialize_template

DAY_ABBR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

ZONE_NAMES = [
    ("endurance", "Endurance (Z2)", 0.56, 0.75),
    ("tempo", "Tempo (Z3)", 0.76, 0.87),
    ("sweet_spot", "Sweet Spot", 0.88, 0.94),
    ("threshold", "Threshold (Z4)", 0.95, 1.05),
    ("vo2max", "VO2max (Z5)", 1.06, 1.20),
    ("anaerobic", "Anaerobic (Z6+)", 1.21, 2.50),
]


def compute_pmc_series(
    activities: list[dict[str, Any]],
    wellness: list[dict[str, Any]],
    days: int = 90,
) -> list[dict[str, Any]]:
    """
    Build a unified daily Performance Management Chart (CTL/ATL/TSB) series,
    enriching missing wellness CTL/ATL using standard 42d / 7d exponential moving averages.
    Also splits daily TSS into commute_tss vs training_tss (and zwift_tss).
    """
    today = date.today()
    start = today - timedelta(days=days - 1)

    well_by_day = {w["date_key"]: w for w in wellness}
    daily_tss: dict[str, dict[str, float]] = {}
    for act in activities:
        dk = act["date_key"]
        tss = float(act.get("tss") or 0.0)
        cat = act.get("category") or "training"
        bucket = daily_tss.setdefault(
            dk, {"total": 0.0, "commute": 0.0, "training": 0.0, "zwift": 0.0}
        )
        bucket["total"] += tss
        if cat in ("commute", "commute_extended"):
            bucket["commute"] += tss
        elif cat == "zwift":
            bucket["zwift"] += tss
            bucket["training"] += tss
        else:
            bucket["training"] += tss

    # Seed initial CTL/ATL from earliest wellness entry if present
    ctl = 42.0
    atl = 42.0
    earliest_w = next((well_by_day[d] for d in sorted(well_by_day) if well_by_day[d].get("ctl") is not None), None)
    if earliest_w:
        ctl = float(earliest_w["ctl"])
        atl = float(earliest_w.get("atl") or ctl)

    series: list[dict[str, Any]] = []
    ctl_history: list[float] = []

    for i in range(days):
        d = start + timedelta(days=i)
        dk = d.isoformat()
        w = well_by_day.get(dk, {})
        tss_info = daily_tss.get(dk, {"total": 0.0, "commute": 0.0, "training": 0.0, "zwift": 0.0})

        if w.get("ctl") is not None and w.get("atl") is not None:
            ctl = float(w["ctl"])
            atl = float(w["atl"])
        else:
            ctl = ctl + (tss_info["total"] - ctl) / 42.0
            atl = atl + (tss_info["total"] - atl) / 7.0

        tsb = float(w["tsb"]) if w.get("tsb") is not None else (ctl - atl)
        ctl_history.append(ctl)
        ramp = w.get("ramp_rate")
        if ramp is None:
            ramp = (ctl - ctl_history[-8]) if len(ctl_history) >= 8 else 0.0

        series.append(
            {
                "date": dk,
                "ctl": round(ctl, 1),
                "atl": round(atl, 1),
                "tsb": round(tsb, 1),
                "ramp_rate": round(float(ramp), 1),
                "acwr": round(atl / max(ctl, 1.0), 2),
                "total_tss": round(tss_info["total"], 1),
                "commute_tss": round(tss_info["commute"], 1),
                "training_tss": round(tss_info["training"], 1),
                "zwift_tss": round(tss_info["zwift"], 1),
                "hrv": w.get("hrv"),
                "resting_hr": w.get("resting_hr"),
                "sleep_hours": round(w["sleep_secs"] / 3600.0, 2) if w.get("sleep_secs") else None,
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
                "subjective_legs": w.get("subjective_legs"),
                "subjective_energy": w.get("subjective_energy"),
                "subjective_soreness": w.get("subjective_soreness"),
            }
        )
    return series


def compute_readiness(pmc_series: list[dict[str, Any]], athlete: dict[str, Any]) -> dict[str, Any]:
    """
    Garmin Pro / HRV4Training-inspired daily readiness score (0-100) with transparent component breakdown.
    """
    if not pmc_series:
        return {
            "score": 75,
            "status": "ready",
            "label": "Ready to Train",
            "max_recommended_zone": "threshold",
            "hrv_status": "unknown",
            "hrv_7d_avg": None,
            "hrv_baseline_60d": None,
            "hrv_z_score": None,
            "rhr_latest": None,
            "rhr_baseline_30d": athlete.get("resting_hr_baseline", 50),
            "sleep_latest_h": None,
            "body_battery": None,
            "factors": [],
            "guardrails": ["No wellness history synced yet — start with moderate Z2/Sweet Spot."],
        }

    latest = pmc_series[-1]
    prev_day = pmc_series[-2] if len(pmc_series) >= 2 else latest
    as_of_date = latest["date"]

    hrv_vals_60 = [p["hrv"] for p in pmc_series[-60:] if p.get("hrv") is not None]
    hrv_vals_7 = [p["hrv"] for p in pmc_series[-7:] if p.get("hrv") is not None]
    rhr_vals_30 = [p["resting_hr"] for p in pmc_series[-30:] if p.get("resting_hr") is not None]
    sleep_vals_3 = [p["sleep_hours"] for p in pmc_series[-3:] if p.get("sleep_hours") is not None]

    hrv_row = next((p for p in reversed(pmc_series[-7:]) if p.get("hrv") is not None), None)
    hrv_date = hrv_row["date"] if hrv_row else None
    hrv_is_today = hrv_date == as_of_date

    rhr_row = next((p for p in reversed(pmc_series[-7:]) if p.get("resting_hr") is not None), None)
    rhr_date = rhr_row["date"] if rhr_row else None
    rhr_is_today = rhr_date == as_of_date

    sleep_row = next((p for p in reversed(pmc_series[-3:]) if p.get("sleep_hours") is not None), None)
    sleep_date = sleep_row["date"] if sleep_row else None
    sleep_is_today = sleep_date == as_of_date

    hrv_base = mean(hrv_vals_60) if hrv_vals_60 else None
    hrv_sd = max(pstdev(hrv_vals_60), 3.0) if len(hrv_vals_60) >= 7 else 6.0
    hrv_7 = mean(hrv_vals_7) if hrv_vals_7 else None
    hrv_latest = latest.get("hrv") or (hrv_vals_7[-1] if hrv_vals_7 else None)
    hrv_z = ((hrv_7 - hrv_base) / hrv_sd) if (hrv_7 is not None and hrv_base is not None) else 0.0

    rhr_base = mean(rhr_vals_30) if rhr_vals_30 else float(athlete.get("resting_hr_baseline", 50))
    rhr_latest = latest.get("resting_hr") or (rhr_vals_30[-1] if rhr_vals_30 else rhr_base)
    rhr_delta = rhr_latest - rhr_base

    sleep_latest = latest.get("sleep_hours") or (sleep_vals_3[-1] if sleep_vals_3 else 7.2)
    sleep_score_raw = latest.get("sleep_score")
    body_battery = latest.get("body_battery")
    tsb = float(latest.get("tsb") or 0.0)
    acwr = float(latest.get("acwr") or 1.0)
    yesterday_tss = float(prev_day.get("total_tss") or 0.0)

    # Component scores (0-100)
    # 1. HRV (weight 30%)
    if hrv_z >= -0.35:
        hrv_comp = min(100.0, 82.0 + hrv_z * 14.0)
        hrv_status = "balanced" if hrv_z <= 1.2 else "high"
    elif hrv_z >= -1.0:
        hrv_comp = 65.0 + (hrv_z + 1.0) * 26.0
        hrv_status = "unbalanced"
    else:
        hrv_comp = max(20.0, 58.0 + (hrv_z + 1.0) * 22.0)
        hrv_status = "low"

    # 2. Sleep (weight 25%)
    if sleep_score_raw is not None:
        sleep_comp = float(sleep_score_raw)
    else:
        sleep_comp = max(25.0, min(100.0, (sleep_latest / 7.8) * 90.0))

    # 3. Form / Acute Load (weight 25%)
    if -12 <= tsb <= 15:
        form_comp = 88.0 - abs(tsb - 2) * 0.8
    elif tsb < -12:
        form_comp = max(25.0, 78.0 + (tsb + 12) * 2.4)
    else:
        form_comp = 80.0
    if yesterday_tss > 110:
        form_comp = max(25.0, form_comp - 10.0)

    # 4. Resting HR & Body Battery (weight 20%)
    rhr_comp = max(30.0, min(100.0, 88.0 - max(0.0, rhr_delta) * 7.5))
    if body_battery is not None:
        recovery_comp = 0.55 * rhr_comp + 0.45 * float(body_battery)
    else:
        recovery_comp = rhr_comp

    score = 0.30 * hrv_comp + 0.25 * sleep_comp + 0.25 * form_comp + 0.20 * recovery_comp

    # Optional subjective check-in modulation (-12 to +6)
    subj_legs = latest.get("subjective_legs")
    subj_energy = latest.get("subjective_energy")
    if subj_legs is not None and subj_energy is not None:
        subj_avg = (subj_legs + subj_energy) / 2.0  # 1..5
        score += (subj_avg - 3.0) * 5.0

    score = int(round(max(10.0, min(99.0, score))))

    guardrails: list[str] = []
    if hrv_z < -1.2:
        guardrails.append(f"HRV suppressed ({hrv_z:.1f} SD below 60d baseline) — avoid VO2max/Anaerobic today.")
    if rhr_delta >= 4.0:
        guardrails.append(f"Resting HR elevated +{rhr_delta:.1f} bpm above baseline — monitor fatigue/illness.")
    if sleep_latest < 6.2:
        guardrails.append(f"Short sleep ({sleep_latest:.1f}h) — cap intensity at Endurance/Tempo or shorten intervals.")
    if tsb < -22:
        guardrails.append(f"Deep fatigue (TSB {tsb:.1f}) — schedule recovery spin or easy Z1 commute.")
    if acwr > 1.35:
        guardrails.append(f"High acute:chronic load ratio ({acwr:.2f}) — prevent overreaching this week.")

    if score >= 80 and not guardrails:
        status, label, max_zone = "prime", "Prime for Quality", "vo2max"
    elif score >= 65 and hrv_z > -1.2 and tsb > -22:
        status, label, max_zone = "ready", "Ready to Train", "threshold"
    elif score >= 48:
        status, label, max_zone = "caution", "Moderate / Endurance Only", "endurance"
    else:
        status, label, max_zone = "recover", "Recovery Recommended", "recovery"

    if not guardrails:
        guardrails.append("Physiological markers are green — cleared for quality structured work.")

    factors = [
        {
            "name": "HRV Trend (7d vs 60d)",
            "value": f"{hrv_7:.0f} ms" if hrv_7 else "—",
            "detail": f"Base {hrv_base:.0f} ms ({hrv_z:+.1f} SD)" if hrv_base else "Building baseline",
            "score": round(hrv_comp),
            "status": "good" if hrv_comp >= 72 else ("warn" if hrv_comp >= 52 else "low"),
        },
        {
            "name": "Sleep",
            "value": f"{sleep_latest:.1f} h",
            "detail": (
                (f"Score {sleep_score_raw:.0f}/100" if sleep_score_raw else "Estimated from duration")
                + ("" if sleep_is_today or not sleep_date else f" (from {sleep_date} — today not synced yet)")
            ),
            "score": round(sleep_comp),
            "status": "good" if sleep_comp >= 75 else ("warn" if sleep_comp >= 58 else "low"),
        },
        {
            "name": "Training Form (TSB)",
            "value": f"{tsb:+.1f}",
            "detail": f"CTL {latest['ctl']:.0f} · ATL {latest['atl']:.0f} · ACWR {acwr:.2f}",
            "score": round(form_comp),
            "status": "good" if form_comp >= 72 else ("warn" if form_comp >= 52 else "low"),
        },
        {
            "name": "RHR & Recovery",
            "value": f"{rhr_latest:.0f} bpm",
            "detail": (
                f"{rhr_delta:+.1f} bpm vs base · BB {body_battery:.0f}"
                if body_battery is not None
                else f"{rhr_delta:+.1f} bpm vs 30d base"
            ),
            "score": round(recovery_comp),
            "status": "good" if recovery_comp >= 72 else ("warn" if recovery_comp >= 52 else "low"),
        },
    ]

    return {
        "as_of_date": as_of_date,
        "score": score,
        "status": status,
        "label": label,
        "max_recommended_zone": max_zone,
        "hrv_status": hrv_status,
        "hrv_latest": round(hrv_latest, 1) if hrv_latest is not None else None,
        "hrv_date": hrv_date,
        "hrv_is_today": hrv_is_today,
        "hrv_7d_avg": round(hrv_7, 1) if hrv_7 is not None else None,
        "hrv_baseline_60d": round(hrv_base, 1) if hrv_base is not None else None,
        "hrv_z_score": round(hrv_z, 2),
        "rhr_latest": round(rhr_latest, 1),
        "rhr_date": rhr_date,
        "rhr_is_today": rhr_is_today,
        "rhr_baseline_30d": round(rhr_base, 1),
        "sleep_latest_h": round(sleep_latest, 2),
        "sleep_date": sleep_date,
        "sleep_is_today": sleep_is_today,
        "sleep_score": round(sleep_score_raw, 0) if sleep_score_raw is not None else None,
        "body_battery": round(body_battery, 0) if body_battery is not None else None,
        "factors": factors,
        "guardrails": guardrails,
    }


def compute_progression_levels(
    activities: list[dict[str, Any]],
    ftp: float,
) -> list[dict[str, Any]]:
    """
    TrainerRoad-style Progression Levels (1.0 - 10.0) across 6 energy systems,
    computed from rolling 42-day power-zone distributions & IF/duration with time decay.
    """
    today = date.today()
    scores = {z[0]: 1.5 for z in ZONE_NAMES}
    last_hit: dict[str, int | None] = {z[0]: None for z in ZONE_NAMES}

    for act in activities:
        try:
            d = date.fromisoformat(act["date_key"])
        except Exception:
            continue
        age_days = (today - d).days
        if age_days < 0 or age_days > 42:
            continue

        # Exponential decay (half-life ~24 days)
        decay = math.exp(-age_days / 32.0)
        duration_min = (act.get("moving_time_s") or 0) / 60.0
        if_val = float(act.get("intensity_factor") or 0.0)
        pzones = act.get("power_zones")

        if isinstance(pzones, dict) and any(pzones.values()):
            # Keys z1..z7 in seconds
            z2_m = float(pzones.get("z2", 0)) / 60.0
            z3_m = float(pzones.get("z3", 0)) / 60.0
            z4_m = float(pzones.get("z4", 0)) / 60.0
            z5_m = float(pzones.get("z5", 0)) / 60.0
            z6_m = (float(pzones.get("z6", 0)) + float(pzones.get("z7", 0))) / 60.0

            if z2_m >= 25:
                scores["endurance"] += min(1.8, (z2_m / 60.0) * 1.1) * decay
                last_hit["endurance"] = min(last_hit["endurance"], age_days) if last_hit["endurance"] is not None else age_days
            if z3_m >= 12:
                scores["tempo"] += min(1.8, (z3_m / 30.0) * 1.15) * decay
                last_hit["tempo"] = min(last_hit["tempo"], age_days) if last_hit["tempo"] is not None else age_days
                # Sweet spot lives at upper Z3 / lower Z4
                if 0.82 <= if_val <= 0.94 or (z3_m >= 15 and z4_m >= 8):
                    scores["sweet_spot"] += min(2.0, ((z3_m * 0.5 + z4_m * 0.7) / 28.0) * 1.25) * decay
                    last_hit["sweet_spot"] = min(last_hit["sweet_spot"], age_days) if last_hit["sweet_spot"] is not None else age_days
            if z4_m >= 10:
                scores["threshold"] += min(2.2, (z4_m / 24.0) * 1.3) * decay
                last_hit["threshold"] = min(last_hit["threshold"], age_days) if last_hit["threshold"] is not None else age_days
            if z5_m >= 5:
                scores["vo2max"] += min(2.3, (z5_m / 12.0) * 1.45) * decay
                last_hit["vo2max"] = min(last_hit["vo2max"], age_days) if last_hit["vo2max"] is not None else age_days
            if z6_m >= 2.5:
                scores["anaerobic"] += min(2.2, (z6_m / 6.0) * 1.4) * decay
                last_hit["anaerobic"] = min(last_hit["anaerobic"], age_days) if last_hit["anaerobic"] is not None else age_days
        else:
            # Fallback using overall Intensity Factor & duration
            if duration_min < 20 or if_val <= 0.50:
                continue
            if if_val < 0.75:
                zone_key = "endurance"
            elif if_val < 0.85:
                zone_key = "tempo"
            elif if_val < 0.92:
                zone_key = "sweet_spot"
            elif if_val < 1.01:
                zone_key = "threshold"
            else:
                zone_key = "vo2max"
            scores[zone_key] += min(2.0, (duration_min / 45.0) * 1.1) * decay
            last_hit[zone_key] = min(last_hit[zone_key], age_days) if last_hit[zone_key] is not None else age_days

    out = []
    for key, label, low_pct, high_pct in ZONE_NAMES:
        lvl = round(min(10.0, max(1.0, scores[key])), 1)
        days_since = last_hit[key]
        status = "fresh" if (days_since is not None and days_since <= 7) else (
            "maintaining" if (days_since is not None and days_since <= 16) else "decaying"
        )
        out.append(
            {
                "zone": key,
                "label": label,
                "level": lvl,
                "watts_range": f"{round(ftp * low_pct)}–{round(ftp * min(high_pct, 1.5))} W",
                "days_since_trained": days_since,
                "status": status,
            }
        )
    return out


def compute_commute_analytics(
    activities: list[dict[str, Any]],
    commute_rules: dict[str, Any],
) -> dict[str, Any]:
    """
    Analyze weekday commute training load & detect 'commute intensity creep'.
    """
    today = date.today()
    max_if_warn = float(commute_rules.get("max_commute_if_warning", 0.72))

    last_7 = [a for a in activities if (today - date.fromisoformat(a["date_key"])).days < 7]
    last_28 = [a for a in activities if (today - date.fromisoformat(a["date_key"])).days < 28]

    def split_stats(items: list[dict[str, Any]]) -> dict[str, Any]:
        commutes = [a for a in items if a.get("category") in ("commute", "commute_extended")]
        training = [a for a in items if a.get("category") not in ("commute", "commute_extended")]
        c_tss = sum(float(a.get("tss") or 0) for a in commutes)
        t_tss = sum(float(a.get("tss") or 0) for a in training)
        total = c_tss + t_tss
        c_ifs = [float(a["intensity_factor"]) for a in commutes if a.get("intensity_factor")]
        c_km = sum(float(a.get("distance_m") or 0) for a in commutes) / 1000.0
        c_hrs = sum(float(a.get("moving_time_s") or 0) for a in commutes) / 3600.0
        t_hrs = sum(float(a.get("moving_time_s") or 0) for a in training) / 3600.0
        return {
            "commute_count": len(commutes),
            "training_count": len(training),
            "commute_tss": round(c_tss, 1),
            "training_tss": round(t_tss, 1),
            "total_tss": round(total, 1),
            "commute_share_pct": round((c_tss / total) * 100.0, 1) if total > 0 else 0.0,
            "avg_commute_if": round(mean(c_ifs), 2) if c_ifs else None,
            "commute_km": round(c_km, 1),
            "commute_hours": round(c_hrs, 2),
            "training_hours": round(t_hrs, 2),
        }

    s7 = split_stats(last_7)
    s28 = split_stats(last_28)

    recent_commutes = [
        a for a in last_7 if a.get("category") in ("commute", "commute_extended")
    ]
    hot_commutes = [
        a for a in recent_commutes
        if (a.get("intensity_factor") or 0) > max_if_warn
    ]
    creep_detected = len(hot_commutes) >= 2 or ((s7["avg_commute_if"] or 0) > max_if_warn)
    creep_message = (
        f"Intensity creep alert: {len(hot_commutes)} of your last {len(recent_commutes)} commutes exceeded IF {max_if_warn:.2f} (avg {s7['avg_commute_if']:.2f}). Ease back to Z1/Z2 on commutes to protect quality Zwift intervals."
        if creep_detected and recent_commutes
        else "Commute pacing is well controlled in Z1/Z2 — great aerobic base without stealing freshness."
    )

    strava_hidden = sum(
        1 for a in last_28 if a.get("category") == "commute" and a.get("strava_status") == "not_eligible"
    )
    strava_pending = sum(
        1 for a in activities if a.get("strava_status") in ("pending_review", "queued")
    )

    return {
        "last_7d": s7,
        "last_28d": s28,
        "creep_detected": creep_detected,
        "creep_threshold_if": max_if_warn,
        "creep_message": creep_message,
        "hot_commute_count_7d": len(hot_commutes),
        "commutes_kept_off_strava_28d": strava_hidden,
        "strava_pending_review": strava_pending,
    }


def compute_history_analytics(
    activities: list[dict[str, Any]],
    weeks: int = 12,
) -> dict[str, Any]:
    """
    Strava-inspired historical overview + detailed Commute Time analytics:
    - Weekly volume bars (km, hours, tss, elevation split by commute / zwift / outdoor)
    - Strava-style Mon-Sun weekly bubble grid (most recent N weeks)
    - Detailed one-way commute time stats (avg, median, fastest PR, morning vs evening split,
      and chronological commute time/speed/EF trend series)
    """
    today = date.today()
    # Align to Monday of the current week
    curr_mon = today - timedelta(days=today.weekday())
    first_mon = curr_mon - timedelta(weeks=weeks - 1)

    # 1. Overall totals across the provided activity slice
    cycling = [a for a in activities if a.get("category") not in ("strength", "cross_training")]
    strength = [a for a in activities if a.get("category") == "strength"]
    total_km = sum(float(a.get("distance_m") or 0) for a in cycling) / 1000.0
    total_hours = sum(float(a.get("moving_time_s") or 0) for a in cycling) / 3600.0
    total_elev = sum(float(a.get("elevation_m") or 0) for a in cycling)
    total_tss = sum(float(a.get("tss") or 0) for a in activities)

    # 2. Weekly buckets (chronological for charts + reverse for Strava bubble log)
    week_map: dict[str, dict[str, Any]] = {}
    for w_idx in range(weeks):
        w_start = first_mon + timedelta(weeks=w_idx)
        wk_key = w_start.isoformat()
        week_map[wk_key] = {
            "week_start": wk_key,
            "week_label": w_start.strftime("%b %d"),
            "commute_km": 0.0,
            "zwift_km": 0.0,
            "outdoor_km": 0.0,
            "total_km": 0.0,
            "commute_hours": 0.0,
            "zwift_hours": 0.0,
            "outdoor_hours": 0.0,
            "total_hours": 0.0,
            "total_tss": 0.0,
            "elevation_m": 0.0,
            "ride_count": 0,
            "strength_count": 0,
            "days": {d: [] for d in range(7)},  # 0=Mon..6=Sun
        }

    for act in activities:
        try:
            d = date.fromisoformat(act["date_key"])
        except Exception:
            continue
        w_start = d - timedelta(days=d.weekday())
        wk_key = w_start.isoformat()
        if wk_key not in week_map:
            continue
        b = week_map[wk_key]
        cat = act.get("category") or "training"
        km = float(act.get("distance_m") or 0) / 1000.0
        hrs = float(act.get("moving_time_s") or 0) / 3600.0
        tss = float(act.get("tss") or 0)
        elev = float(act.get("elevation_m") or 0)

        b["total_tss"] += tss
        if cat == "strength":
            b["strength_count"] += 1
        elif cat == "cross_training":
            pass
        else:
            b["ride_count"] += 1
            b["total_km"] += km
            b["total_hours"] += hrs
            b["elevation_m"] += elev
            if cat in ("commute", "commute_extended"):
                b["commute_km"] += km
                b["commute_hours"] += hrs
            elif cat == "zwift":
                b["zwift_km"] += km
                b["zwift_hours"] += hrs
            else:
                b["outdoor_km"] += km
                b["outdoor_hours"] += hrs

        b["days"][d.weekday()].append(
            {
                "id": act["id"],
                "name": act["name"],
                "date": act["date_key"],
                "category": cat,
                "km": round(km, 1),
                "minutes": round(hrs * 60),
                "tss": round(tss),
            }
        )

    weekly_series: list[dict[str, Any]] = []
    for wk_key in sorted(week_map.keys()):
        b = week_map[wk_key]
        weekly_series.append(
            {
                "week_start": b["week_start"],
                "week_label": b["week_label"],
                "commute_km": round(b["commute_km"], 1),
                "zwift_km": round(b["zwift_km"], 1),
                "outdoor_km": round(b["outdoor_km"], 1),
                "total_km": round(b["total_km"], 1),
                "commute_hours": round(b["commute_hours"], 2),
                "zwift_hours": round(b["zwift_hours"], 2),
                "outdoor_hours": round(b["outdoor_hours"], 2),
                "total_hours": round(b["total_hours"], 2),
                "total_tss": round(b["total_tss"]),
                "elevation_m": round(b["elevation_m"]),
                "ride_count": b["ride_count"],
                "strength_count": b["strength_count"],
                "days": [b["days"][i] for i in range(7)],
            }
        )

    # 3. Commute Time & Efficiency Deep Dive (standard commutes only for clean time comparison)
    std_commutes = [
        a for a in activities
        if a.get("category") == "commute" and (a.get("moving_time_s") or 0) >= 300 and (a.get("distance_m") or 0) >= 1000
    ]
    all_commutes = [a for a in activities if a.get("category") in ("commute", "commute_extended")]

    def _hour_of(act: dict[str, Any]) -> int:
        s = act.get("start_date_local") or ""
        try:
            return int(s[11:13])
        except Exception:
            return 12

    morning_c = [a for a in std_commutes if _hour_of(a) < 12]
    evening_c = [a for a in std_commutes if _hour_of(a) >= 12]

    def _leg_summary(items: list[dict[str, Any]]) -> dict[str, Any]:
        if not items:
            return {"count": 0, "avg_min": None, "avg_speed_kmh": None, "avg_watts": None, "avg_hr": None}
        mins = [a["moving_time_s"] / 60.0 for a in items]
        speeds = [(a["distance_m"] / 1000.0) / (a["moving_time_s"] / 3600.0) for a in items]
        watts = [float(a["normalized_watts"] or a["avg_watts"]) for a in items if (a.get("normalized_watts") or a.get("avg_watts"))]
        hrs = [float(a["avg_hr"]) for a in items if a.get("avg_hr")]
        return {
            "count": len(items),
            "avg_min": round(mean(mins), 1),
            "avg_speed_kmh": round(mean(speeds), 1),
            "avg_watts": round(mean(watts)) if watts else None,
            "avg_hr": round(mean(hrs)) if hrs else None,
        }

    commute_trend = []
    for a in reversed(std_commutes):  # chronological
        dur_min = a["moving_time_s"] / 60.0
        km = a["distance_m"] / 1000.0
        speed_kmh = km / (a["moving_time_s"] / 3600.0)
        leg = "Morning" if _hour_of(a) < 12 else "Evening"
        commute_trend.append(
            {
                "id": a["id"],
                "date": a["date_key"],
                "leg": leg,
                "minutes": round(dur_min, 1),
                "km": round(km, 1),
                "speed_kmh": round(speed_kmh, 1),
                "avg_hr": round(a["avg_hr"]) if a.get("avg_hr") else None,
                "np_w": round(a["normalized_watts"]) if a.get("normalized_watts") else None,
                "if": round(a["intensity_factor"], 2) if a.get("intensity_factor") else None,
                "ef": round(a["efficiency_factor"], 2) if a.get("efficiency_factor") else None,
            }
        )

    fastest = min(std_commutes, key=lambda a: a["moving_time_s"]) if std_commutes else None
    slowest = max(std_commutes, key=lambda a: a["moving_time_s"]) if std_commutes else None
    total_commute_km = sum(float(a.get("distance_m") or 0) for a in all_commutes) / 1000.0
    total_commute_hours = sum(float(a.get("moving_time_s") or 0) for a in all_commutes) / 3600.0

    # Compare recent 14 commutes vs previous 14 commutes to show improvement trend
    recent_mins = [c["minutes"] for c in commute_trend[-14:]]
    earlier_mins = [c["minutes"] for c in commute_trend[-28:-14]]
    time_delta_min = (
        round(mean(recent_mins) - mean(earlier_mins), 1)
        if recent_mins and earlier_mins
        else None
    )

    commute_summary = {
        "total_commutes": len(all_commutes),
        "standard_commutes": len(std_commutes),
        "total_km": round(total_commute_km, 1),
        "total_hours": round(total_commute_hours, 1),
        "est_co2_saved_kg": round(total_commute_km * 0.17, 1),  # ~170g CO2/km average passenger car
        "avg_one_way_min": round(mean([a["moving_time_s"] / 60.0 for a in std_commutes]), 1) if std_commutes else None,
        "avg_speed_kmh": round(mean([(a["distance_m"] / 1000.0) / (a["moving_time_s"] / 3600.0) for a in std_commutes]), 1) if std_commutes else None,
        "fastest": (
            {
                "id": fastest["id"],
                "date": fastest["date_key"],
                "minutes": round(fastest["moving_time_s"] / 60.0, 1),
                "speed_kmh": round((fastest["distance_m"] / 1000.0) / (fastest["moving_time_s"] / 3600.0), 1),
                "km": round(fastest["distance_m"] / 1000.0, 1),
                "leg": "Morning" if _hour_of(fastest) < 12 else "Evening",
            }
            if fastest
            else None
        ),
        "slowest_min": round(slowest["moving_time_s"] / 60.0, 1) if slowest else None,
        "time_delta_recent_min": time_delta_min,
        "morning": _leg_summary(morning_c),
        "evening": _leg_summary(evening_c),
        "trend": commute_trend[-60:],
    }

    return {
        "totals": {
            "rides": len(cycling),
            "strength_sessions": len(strength),
            "total_km": round(total_km, 1),
            "total_hours": round(total_hours, 1),
            "total_elevation_m": round(total_elev),
            "total_tss": round(total_tss),
        },
        "weekly_series": weekly_series,
        "bubble_weeks": list(reversed(weekly_series[-10:])),  # Most recent 10 weeks on top like Strava Training Log
        "commute_analytics": commute_summary,
    }


def compute_ftp_intelligence(
    settings: dict[str, Any],
    activities: list[dict[str, Any]],
    pmc_series: list[dict[str, Any]],
    ftp_history_rows: list[dict[str, Any]],
    weekly_plan: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    TrainerRoad-inspired AI FTP Detection, Historical FTP Tracking & 28d/56d Forecast.
    Combines Intervals.icu rolling eFTP (icu_rolling_ftp), Critical Power (icu_pm_cp),
    W' anaerobic reserve, sub-maximal Aerobic Efficiency (EF) trend, and rebuild/ramp physiology.
    """
    athlete = settings["athlete"]
    set_ftp = int(round(float(athlete.get("ftp") or 250)))
    weight_kg = max(40.0, float(athlete.get("weight_kg") or 74.0))
    today = date.today()

    # 1. Extract chronological FTP / eFTP / CP / W' points from activities & ftp_history
    by_date: dict[str, dict[str, Any]] = {}
    ef_points: list[tuple[str, float]] = []
    peak_eftp_seen = set_ftp
    latest_rolling_eftp: float | None = None
    latest_rolling_date: str | None = None
    latest_cp: float | None = None
    latest_w_prime_kj: float | None = None
    power_rides_42d = 0

    for act in sorted(activities, key=lambda a: a["start_date_local"]):
        if act.get("category") in ("strength", "cross_training"):
            continue
        dk = act["date_key"]
        raw = {}
        if act.get("raw_json"):
            try:
                raw = json.loads(act["raw_json"])
            except Exception:
                raw = {}

        icu_ftp = raw.get("icu_ftp")
        rolling_ftp = raw.get("icu_rolling_ftp") or raw.get("icu_eftp")
        pm_cp = raw.get("icu_pm_cp") or raw.get("icu_pm_ftp")
        w_prime = raw.get("icu_pm_w_prime")
        ef = act.get("efficiency_factor") or raw.get("icu_efficiency_factor")
        np_w = act.get("normalized_watts") or act.get("avg_watts")

        try:
            age_d = (today - date.fromisoformat(dk)).days
        except Exception:
            age_d = 999

        if np_w and age_d <= 42:
            power_rides_42d += 1

        if ef and float(ef) > 0.5:
            ef_points.append((dk, float(ef)))

        # Demo-mode / non-Intervals fallback: estimate rolling eFTP from solid efforts (>=20 min)
        if rolling_ftp is None and np_w and (act.get("moving_time_s") or 0) >= 1200:
            if_val = float(act.get("intensity_factor") or 0)
            if if_val >= 0.78:
                rolling_ftp = round(float(np_w) / max(0.84, min(1.02, if_val)))

        if rolling_ftp is not None:
            rf = float(rolling_ftp)
            peak_eftp_seen = max(peak_eftp_seen, int(round(rf)))
            latest_rolling_eftp = rf
            latest_rolling_date = dk
        if icu_ftp is not None:
            peak_eftp_seen = max(peak_eftp_seen, int(round(float(icu_ftp))))
        if pm_cp is not None:
            latest_cp = float(pm_cp)
        if w_prime is not None:
            latest_w_prime_kj = round(float(w_prime) / 1000.0, 1)

        if any(x is not None for x in (icu_ftp, rolling_ftp, pm_cp)):
            entry = by_date.setdefault(dk, {"date": dk})
            if icu_ftp is not None:
                entry["set_ftp"] = int(round(float(icu_ftp)))
            if rolling_ftp is not None:
                entry["eftp"] = int(round(float(rolling_ftp)))
            if pm_cp is not None:
                entry["cp"] = int(round(float(pm_cp)))
            if w_prime is not None:
                entry["w_prime_kj"] = round(float(w_prime) / 1000.0, 1)

    for fh in ftp_history_rows:
        dk = fh["date_key"]
        entry = by_date.setdefault(dk, {"date": dk})
        entry["set_ftp"] = int(fh["ftp_w"])
        peak_eftp_seen = max(peak_eftp_seen, int(fh["ftp_w"]))

    # Ensure today's Set FTP appears at the end of historical series
    today_str = today.isoformat()
    today_entry = by_date.setdefault(today_str, {"date": today_str})
    today_entry["set_ftp"] = set_ftp

    # 2. Sub-maximal Aerobic Efficiency (EF) drift check (last 30d vs prior 60d)
    ef_recent = [v for dk, v in ef_points if (today - date.fromisoformat(dk)).days <= 30]
    ef_prior = [v for dk, v in ef_points if 30 < (today - date.fromisoformat(dk)).days <= 120]
    ef_delta_pct = 0.0
    if len(ef_recent) >= 2 and len(ef_prior) >= 2:
        ef_delta_pct = ((mean(ef_recent) - mean(ef_prior)) / max(mean(ef_prior), 0.5)) * 100.0

    # 3. Compute Live Detected eFTP
    # Trust Intervals.icu's rolling power-curve eFTP directly when fresh (<= 21d) to avoid
    # double-counting recent gains via EF noise. Only apply a gentle sub-max EF nudge when
    # rolling eFTP is stale (> 21d without a hard power-curve update).
    rolling_age_days: int | None = None
    if latest_rolling_date:
        try:
            rolling_age_days = (today - date.fromisoformat(latest_rolling_date)).days
        except Exception:
            rolling_age_days = None

    if latest_rolling_eftp is not None:
        if rolling_age_days is not None and rolling_age_days > 21 and abs(ef_delta_pct) >= 1.5:
            ef_nudge = max(-0.02, min(0.02, (ef_delta_pct / 100.0) * 0.35))
            detected_ftp = int(round(latest_rolling_eftp * (1.0 + ef_nudge)))
            source_detail = (
                f"Intervals.icu rolling eFTP ({round(latest_rolling_eftp)} W on {latest_rolling_date}, "
                f"{ef_delta_pct:+.1f}% EF base adjustment)"
            )
        else:
            detected_ftp = int(round(latest_rolling_eftp))
            source_detail = (
                f"Intervals.icu rolling eFTP ({round(latest_rolling_eftp)} W on {latest_rolling_date})"
                + (f" · EF trend {ef_delta_pct:+.1f}%" if abs(ef_delta_pct) >= 1.5 else "")
            )
    elif latest_cp is not None:
        detected_ftp = int(round(latest_cp * 1.02))
        source_detail = f"Power-model Critical Power ({round(latest_cp)} W)"
    else:
        detected_ftp = set_ftp
        source_detail = "Using configured FTP (sync more power rides to calibrate eFTP)"

    today_entry["eftp"] = detected_ftp

    delta_w = detected_ftp - set_ftp
    delta_pct = round((delta_w / max(set_ftp, 1)) * 100.0, 1)

    if power_rides_42d >= 4 and latest_rolling_eftp is not None:
        confidence = "high"
    elif power_rides_42d >= 1 and latest_rolling_eftp is not None:
        confidence = "medium"
    else:
        confidence = "low"

    if delta_w <= -8:
        verdict = "recalibrate_down"
        verdict_label = "Recalibrate FTP Recommended"
        verdict_summary = (
            f"Your detected eFTP ({detected_ftp} W) is {abs(delta_w)} W below your current Set FTP ({set_ftp} W). "
            f"Accepting {detected_ftp} W prevents Sweet Spot sessions from feeling like all-out Threshold while you rebuild."
        )
    elif delta_w >= 5:
        verdict = "upgrade_ready"
        verdict_label = "FTP Gain Detected"
        verdict_summary = (
            f"Your recent power curve and efficiency support +{delta_w} W ({delta_pct:+.1f}%). "
            f"Accept {detected_ftp} W to keep your Zwift intervals progressing."
        )
    else:
        verdict = "on_target"
        verdict_label = "FTP Dialed In"
        verdict_summary = (
            f"Set FTP ({set_ftp} W) aligns closely with detected eFTP ({detected_ftp} W, {delta_w:+d} W). Keep stacking consistency."
        )

    # 4. 28-Day & 56-Day FTP Prediction (Physiological Rebuild + Ramp Model)
    latest_ctl = float(pmc_series[-1]["ctl"]) if pmc_series else 20.0
    planned_weekly_tss = (
        sum(float(d.get("planned_tss") or 0) for d in weekly_plan)
        if weekly_plan
        else max(240.0, latest_ctl * 7.5)
    )
    # Effective weekly load gain (how much stimulus above current CTL maintenance)
    target_ctl_28d = latest_ctl + ((planned_weekly_tss / 7.0) - latest_ctl) * (1.0 - math.exp(-28.0 / 42.0))
    ctl_gain_28d = max(0.0, target_ctl_28d - latest_ctl)

    # Muscle-memory rebuild factor: regaining previous peak FTP happens faster than setting a brand-new all-time high
    headroom_to_peak = max(0, peak_eftp_seen - detected_ftp)
    is_rebuilding = headroom_to_peak >= 8

    # Base 28-day % gain: 1.2%–4.5% when rebuilding from low CTL, 0.8%–2.4% at high CTL
    base_rate_28d = 0.012 + min(0.022, ctl_gain_28d * 0.0012)
    if is_rebuilding:
        rebuild_bonus = min(0.028, (headroom_to_peak / max(detected_ftp, 1)) * 0.28)
        gain_pct_28d = min(0.055, base_rate_28d + rebuild_bonus)
    else:
        gain_pct_28d = min(0.028, base_rate_28d)

    # Slight dampening if planned weekly TSS is very low (<160)
    if planned_weekly_tss < 160:
        gain_pct_28d *= 0.45

    # Feed Aerobic Efficiency (EF) trend into the forward forecast rather than inflating today's eFTP
    if abs(ef_delta_pct) >= 1.5:
        ef_forecast_adj = max(-0.005, min(0.008, (ef_delta_pct / 100.0) * 0.15))
        gain_pct_28d = max(0.0, min(0.06, gain_pct_28d + ef_forecast_adj))

    forecast_28d = int(round(detected_ftp * (1.0 + gain_pct_28d)))
    forecast_56d = int(round(detected_ftp * (1.0 + gain_pct_28d * 1.78)))
    forecast_28d_low = int(round(detected_ftp * (1.0 + gain_pct_28d * 0.55)))
    forecast_28d_high = int(round(detected_ftp * (1.0 + gain_pct_28d * 1.35)))

    # Build combined chart series: historical points + 8 weekly forecast projection points
    hist_points = [by_date[k] for k in sorted(by_date.keys())]
    # Carry forward set_ftp smoothly so line is continuous
    last_set = set_ftp
    for pt in hist_points:
        if "set_ftp" in pt:
            last_set = pt["set_ftp"]
        else:
            pt["set_ftp"] = last_set
        pt["forecast_ftp"] = None

    # Anchor forecast at today's detected_ftp
    if hist_points:
        hist_points[-1]["forecast_ftp"] = detected_ftp

    forecast_points: list[dict[str, Any]] = []
    for wk in range(1, 9):
        fd = (today + timedelta(days=wk * 7)).isoformat()
        frac = wk / 8.0
        # Smooth concave adaptation curve
        proj = int(round(detected_ftp + (forecast_56d - detected_ftp) * (frac ** 0.85)))
        forecast_points.append(
            {
                "date": fd,
                "set_ftp": None,
                "eftp": None,
                "forecast_ftp": proj,
                "is_forecast": True,
            }
        )

    levers = [
        f"Planned weekly stimulus (~{round(planned_weekly_tss)} TSS/wk) lifts Fitness (CTL) from {latest_ctl:.0f} → ~{target_ctl_28d:.0f} over 28 days.",
        (
            f"Rebuild advantage: you previously held {peak_eftp_seen} W — aerobic muscle memory accelerates your return toward {forecast_56d} W."
            if is_rebuilding
            else f"Near peak ceiling ({peak_eftp_seen} W) — steady Sweet Spot + Threshold progression will unlock new watts."
        ),
        "Keep weekday commutes ≤ 68% FTP (Z1/Z2) so both weekly Zwift quality sessions hit full target power.",
    ]

    return {
        "set_ftp": set_ftp,
        "set_w_per_kg": round(set_ftp / weight_kg, 2),
        "detected_ftp": detected_ftp,
        "detected_w_per_kg": round(detected_ftp / weight_kg, 2),
        "delta_w": delta_w,
        "delta_pct": delta_pct,
        "peak_ftp": peak_eftp_seen,
        "latest_cp": round(latest_cp) if latest_cp is not None else None,
        "w_prime_kj": latest_w_prime_kj,
        "ef_delta_pct": round(ef_delta_pct, 1),
        "power_rides_42d": power_rides_42d,
        "confidence": confidence,
        "source_detail": source_detail,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "verdict_summary": verdict_summary,
        "forecast_28d": forecast_28d,
        "forecast_28d_w_per_kg": round(forecast_28d / weight_kg, 2),
        "forecast_28d_range": [forecast_28d_low, forecast_28d_high],
        "forecast_56d": forecast_56d,
        "forecast_56d_w_per_kg": round(forecast_56d / weight_kg, 2),
        "projected_ctl_28d": round(target_ctl_28d, 1),
        "levers": levers,
        "chart_series": hist_points[-36:] + forecast_points,
        "logged_milestones": ftp_history_rows[-12:],
    }


def recommend_next_focus(
    readiness: dict[str, Any],
    progression: list[dict[str, Any]],
    commute_stats: dict[str, Any],
    pmc_series: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Deterministic TrainerRoad-style recommendation for today's workout & 7-day training focus.
    """
    latest = pmc_series[-1] if pmc_series else {"ctl": 45, "atl": 45, "tsb": 0, "ramp_rate": 0}
    prog_map = {p["zone"]: p for p in progression}
    max_zone = readiness["max_recommended_zone"]

    # Determine primary training phase / limiter for FTP + all-round growth
    ss_lvl = prog_map["sweet_spot"]["level"]
    thr_lvl = prog_map["threshold"]["level"]
    vo2_lvl = prog_map["vo2max"]["level"]
    end_lvl = prog_map["endurance"]["level"]

    if latest["tsb"] < -20 or readiness["status"] == "recover":
        phase = "Recovery & Absorption"
        focus_zone = "recovery"
        rationale = "Accumulated fatigue from commutes and training needs 24–48h of low stress so your body absorbs the recent block."
    elif max_zone == "endurance":
        phase = "Aerobic Base & Durability"
        focus_zone = "endurance"
        rationale = "Readiness is moderate today—stack clean Zone 2 aerobic volume and keep commutes strictly easy."
    elif ss_lvl < 4.5 or (end_lvl >= 5.0 and thr_lvl < 4.0):
        phase = "FTP Build — Sweet Spot Progression"
        focus_zone = "sweet_spot"
        rationale = f"Your Endurance ({end_lvl}) is solid, while Sweet Spot ({ss_lvl}) & Threshold ({thr_lvl}) have the highest ROI for lifting FTP."
    elif thr_lvl < 5.5 and max_zone in ("threshold", "vo2max"):
        phase = "FTP Build — Sustained Threshold"
        focus_zone = "threshold"
        rationale = f"You've built a Sweet Spot base ({ss_lvl}); extending time at 95–102% FTP will push your lactate threshold upward."
    elif vo2_lvl < 4.8 and max_zone == "vo2max":
        phase = "Ceiling Raise — VO2max Booster"
        focus_zone = "vo2max"
        rationale = f"Readiness is prime ({readiness['score']}/100) and VO2max ({vo2_lvl}) is lagging behind your aerobic base—ideal day to raise your aerobic ceiling."
    else:
        phase = "Balanced Build — Over-Unders & Tempo"
        focus_zone = "sweet_spot" if max_zone != "vo2max" else "threshold"
        rationale = "Fitness is progressing steadily—focus on lactate clearance (Over-Unders) while keeping weekday commute TSS in Z1/Z2."

    commute_tip = (
        "Keep today's commute strictly <65% FTP (easy spin) so legs stay fresh for structured work."
        if focus_zone in ("sweet_spot", "threshold", "vo2max")
        else "Commute counts as your aerobic stimulus today—stay relaxed, high cadence, zero stoplight sprints."
    )

    return {
        "phase": phase,
        "recommended_zone": focus_zone,
        "max_allowed_zone": max_zone,
        "rationale": rationale,
        "commute_pacing_tip": commute_tip,
        "weekly_tss_target": round(max(260.0, min(620.0, latest["ctl"] * 7.2 + (25 if latest["ramp_rate"] < 4 else -20)))),
        "expected_commute_tss": round(commute_stats["last_7d"]["commute_tss"] or 140.0),
    }


def compute_commute_advisory(
    readiness: dict[str, Any],
    pmc_series: list[dict[str, Any]],
    commute_stats: dict[str, Any],
    athlete: dict[str, Any],
    has_key_workout_today: bool,
    is_commute_day: bool,
) -> dict[str, Any]:
    """
    Explicit Go / Easy-or-Skip / Skip bike commute decision engine.
    Protects key Zwift/Outdoor workouts and recovery when fatigue or HRV risk is elevated.
    """
    ftp = float(athlete.get("ftp", 265))
    one_way_km = float(athlete.get("commute_one_way_km", 11.5))
    est_roundtrip_tss = round((one_way_km * 2 / 24.0) * (0.65 ** 2) * 100.0)

    latest = pmc_series[-1] if pmc_series else {"tsb": 0.0, "acwr": 1.0}
    prev_day = pmc_series[-2] if len(pmc_series) >= 2 else {"total_tss": 0.0}
    score = int(readiness["score"])
    hrv_z = float(readiness.get("hrv_z_score") or 0.0)
    tsb = float(latest.get("tsb") or 0.0)
    yesterday_tss = float(prev_day.get("total_tss") or 0.0)
    creep = bool(commute_stats.get("creep_detected"))

    if not is_commute_day:
        return {
            "verdict": "rest_commute",
            "headline": "Non-Commute Day",
            "reason": "No work commute scheduled today—put your energy straight into your planned ride or recovery.",
            "max_commute_watts": None,
            "est_roundtrip_tss": 0,
            "is_commute_day": False,
        }

    # RED — Skip Bike Commute Today
    if score < 52 or hrv_z < -1.3 or tsb < -20 or (has_key_workout_today and score < 60 and yesterday_tss >= 85):
        reasons = []
        if score < 52:
            reasons.append(f"readiness is low ({score}/100)")
        if hrv_z < -1.3:
            reasons.append(f"HRV is suppressed ({hrv_z:.1f} SD)")
        if tsb < -20:
            reasons.append(f"deep fatigue (TSB {tsb:.1f})")
        if has_key_workout_today and yesterday_tss >= 85:
            reasons.append(f"heavy yesterday ({round(yesterday_tss)} TSS) before today's key workout")
        why = ", ".join(reasons) or "high accumulated fatigue"
        return {
            "verdict": "skip",
            "headline": "Skip Bike Commute Today",
            "reason": f"Fatigue risk detected ({why}). Take transit, car, or WFH today to save ~{est_roundtrip_tss} TSS and protect your legs.",
            "max_commute_watts": 0,
            "est_roundtrip_tss": est_roundtrip_tss,
            "is_commute_day": True,
        }

    # AMBER — Spin Ultra-Easy Z1 or Skip to Protect Tonight's Key Workout
    if (has_key_workout_today and (score < 74 or tsb < -10 or hrv_z < -0.6 or creep)) or yesterday_tss >= 100:
        cap_w = round(ftp * 0.58)
        notes = []
        if has_key_workout_today:
            notes.append("key quality workout scheduled today")
        if hrv_z < -0.6:
            notes.append(f"HRV dipping ({hrv_z:.1f} SD)")
        if creep:
            notes.append("recent commute intensity creep detected")
        if yesterday_tss >= 100:
            notes.append(f"yesterday was a big day ({round(yesterday_tss)} TSS)")
        return {
            "verdict": "caution",
            "headline": "Spin Easy Z1 or Skip Commute",
            "reason": f"Protect your freshness ({'; '.join(notes)}). If riding to work, strictly cap power ≤ {cap_w} W (58% FTP) — or skip the bike commute to hit peak watts tonight.",
            "max_commute_watts": cap_w,
            "est_roundtrip_tss": est_roundtrip_tss,
            "is_commute_day": True,
        }

    # GREEN — Bike Commute Cleared
    cap_w = round(ftp * (0.64 if has_key_workout_today else 0.70))
    return {
        "verdict": "go",
        "headline": "Commute Cleared — Ride Easy Z1/Z2",
        "reason": (
            f"Readiness ({score}/100) and form (TSB {tsb:+.1f}) support stacking today's commute (~{est_roundtrip_tss} TSS) with your training. Keep efforts ≤ {cap_w} W."
        ),
        "max_commute_watts": cap_w,
        "est_roundtrip_tss": est_roundtrip_tss,
        "is_commute_day": True,
    }


def build_weekly_plan(
    settings: dict[str, Any],
    readiness: dict[str, Any],
    progression: list[dict[str, Any]],
    commute_stats: dict[str, Any],
    pmc_series: list[dict[str, Any]],
    planned_workouts: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Generate a 7-day interactive weekly training plan (starting today) combining:
    - Configured Indoor Zwift days (e.g. 2x/wk)
    - Configured Outdoor ride day(s) (e.g. 1x/wk)
    - Configured Strength Training days (with smart interference-effect selection)
    - Daily Commute Go/Easy/Skip guidance
    - Persisted user overrides from planned_workouts
    """
    athlete = settings["athlete"]
    ftp = float(athlete.get("ftp", 265))
    commute_days = set(
        athlete["commute_days"]
        if athlete.get("commute_days") is not None
        else ["Mon", "Tue", "Wed", "Thu", "Fri"]
    )
    zwift_days = set(
        athlete["preferred_zwift_days"]
        if athlete.get("preferred_zwift_days") is not None
        else ["Tue", "Thu"]
    )
    outdoor_days = set(
        athlete["preferred_outdoor_days"]
        if athlete.get("preferred_outdoor_days") is not None
        else ["Sat"]
    )
    strength_days = set(
        athlete["preferred_strength_days"]
        if athlete.get("preferred_strength_days") is not None
        else ["Mon", "Thu"]
    )

    today = date.today()
    next_focus = recommend_next_focus(readiness, progression, commute_stats, pmc_series)

    # Index persisted user/custom workouts by date_key
    saved_by_day: dict[str, list[dict[str, Any]]] = {}
    for pw in planned_workouts:
        saved_by_day.setdefault(pw["date_key"], []).append(pw)

    # Order cycling focus zones across the indoor slots so the week has TrainerRoad variety
    primary_zone = next_focus["recommended_zone"]
    secondary_zone = (
        "vo2max"
        if primary_zone in ("sweet_spot", "threshold") and readiness["max_recommended_zone"] == "vo2max"
        else ("threshold" if primary_zone == "sweet_spot" else "sweet_spot")
    )
    if primary_zone in ("recovery", "endurance"):
        secondary_zone = "endurance"

    indoor_slot_idx = 0
    strength_slot_idx = 0
    week_cards: list[dict[str, Any]] = []

    for offset in range(7):
        d = today + timedelta(days=offset)
        dk = d.isoformat()
        day_name = DAY_ABBR[d.weekday()]
        is_today = offset == 0
        is_commute = day_name in commute_days
        is_zwift = day_name in zwift_days
        is_outdoor = day_name in outdoor_days
        is_strength = day_name in strength_days

        sessions: list[dict[str, Any]] = []
        saved_today = saved_by_day.get(dk, [])

        if saved_today:
            for pw in saved_today:
                tpl = next((t for t in WORKOUT_LIBRARY if t.title == pw["title"]), None)
                sessions.append(
                    {
                        "id": pw["id"],
                        "title": pw["title"],
                        "zone_focus": pw["zone_focus"],
                        "environment": (tpl.environment if tpl else ("strength" if pw["zone_focus"] == "strength" else "indoor")),
                        "duration_min": pw["duration_min"],
                        "target_tss": pw["target_tss"],
                        "intensity_factor": pw["intensity_factor"],
                        "description": pw.get("description", ""),
                        "exercises": tpl.exercises if (tpl and tpl.exercises) else [],
                        "chart_steps": pw.get("chart_steps", []),
                        "intervals_text": pw["intervals_text"],
                        "intervals_event_id": pw.get("intervals_event_id"),
                        "is_saved": True,
                    }
                )
        else:
            # Auto-prescribe cycling session (Indoor Zwift or Outdoor)
            if is_outdoor:
                out_zone = "endurance" if (is_today and readiness["status"] in ("caution", "recover")) else (
                    "sweet_spot" if primary_zone in ("sweet_spot", "threshold", "vo2max") else "endurance"
                )
                w = pick_recommended_workout(out_zone, progression, ftp, environment="outdoor")
                sessions.append({**w, "is_saved": False})
            elif is_zwift:
                zone_choice = primary_zone if indoor_slot_idx == 0 else secondary_zone
                if is_today and readiness["status"] == "recover":
                    zone_choice = "recovery"
                elif is_today and readiness["status"] == "caution" and zone_choice in ("threshold", "vo2max", "anaerobic"):
                    zone_choice = "endurance"
                w = pick_recommended_workout(zone_choice, progression, ftp, environment="indoor")
                sessions.append({**w, "is_saved": False})
                indoor_slot_idx += 1

            # Auto-prescribe Strength session (smart interference spacing!)
            if is_strength:
                tomorrow_name = DAY_ABBR[(d + timedelta(days=1)).weekday()]
                hard_tomorrow = tomorrow_name in zwift_days or tomorrow_name in outdoor_days
                has_bike_today = is_zwift or is_outdoor
                if is_today and readiness["status"] == "recover":
                    tpl_id = "lib-strength-core-stability"
                elif strength_slot_idx == 0 and not hard_tomorrow:
                    tpl_id = "lib-strength-lower-power"
                elif has_bike_today:
                    tpl_id = "lib-strength-maintenance"
                else:
                    tpl_id = "lib-strength-core-stability"
                tpl = next(t for t in WORKOUT_LIBRARY if t.id == tpl_id)
                sw = serialize_template(tpl, ftp)
                if has_bike_today:
                    sw["description"] = f"Do AFTER your ride (or ≥6h apart) — {sw['description']}"
                sessions.append({**sw, "is_saved": False})
                strength_slot_idx += 1

        has_key_bike = any(
            s["environment"] in ("indoor", "outdoor") and s["zone_focus"] not in ("recovery",)
            for s in sessions
        )
        if is_today:
            commute_adv = compute_commute_advisory(
                readiness, pmc_series, commute_stats, athlete, has_key_bike, is_commute
            )
        else:
            # Projected commute guidance for upcoming days
            if not is_commute:
                commute_adv = {
                    "verdict": "rest_commute",
                    "headline": "No Commute",
                    "reason": "Weekend / off-commute day.",
                    "max_commute_watts": None,
                    "est_roundtrip_tss": 0,
                    "is_commute_day": False,
                }
            elif has_key_bike:
                cap_w = round(ftp * 0.62)
                commute_adv = {
                    "verdict": "caution" if readiness["status"] in ("caution", "recover") else "go",
                    "headline": "Easy Z1/Z2 Commute" if readiness["status"] not in ("caution", "recover") else "Easy Z1 or Skip",
                    "reason": f"Key ride scheduled — cap commute ≤ {cap_w} W or skip bike commute if legs feel heavy.",
                    "max_commute_watts": cap_w,
                    "est_roundtrip_tss": round((float(athlete.get("commute_one_way_km", 11.5)) * 2 / 24.0) * 42.25),
                    "is_commute_day": True,
                }
            else:
                cap_w = round(ftp * 0.68)
                commute_adv = {
                    "verdict": "go",
                    "headline": "Commute OK (Z1/Z2)",
                    "reason": f"Easy aerobic commute day (≤ {cap_w} W).",
                    "max_commute_watts": cap_w,
                    "est_roundtrip_tss": round((float(athlete.get("commute_one_way_km", 11.5)) * 2 / 24.0) * 42.25),
                    "is_commute_day": True,
                }

        week_cards.append(
            {
                "date": dk,
                "day_name": day_name,
                "is_today": is_today,
                "is_commute_day": is_commute,
                "commute_advisory": commute_adv,
                "sessions": sessions,
                "planned_tss": round(
                    sum(float(s.get("target_tss") or 0) for s in sessions)
                    + (commute_adv["est_roundtrip_tss"] if commute_adv["verdict"] == "go" else 0)
                ),
            }
        )

    return week_cards


def build_coach_context(
    settings: dict[str, Any],
    activities: list[dict[str, Any]],
    pmc_series: list[dict[str, Any]],
    readiness: dict[str, Any],
    progression: list[dict[str, Any]],
    commute_stats: dict[str, Any],
    next_focus: dict[str, Any],
    commute_advisory: dict[str, Any] | None = None,
    weekly_plan: list[dict[str, Any]] | None = None,
    ftp_intelligence: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Compact (~1,600-2,200 token) pre-computed JSON snapshot passed to llama.cpp models.
    Ensures the LLM focuses purely on coaching nuance rather than doing telemetry arithmetic.
    """
    athlete = settings["athlete"]
    latest = pmc_series[-1] if pmc_series else {}
    prev_day = pmc_series[-2] if len(pmc_series) >= 2 else {}
    completed_7 = pmc_series[-8:-1] if len(pmc_series) >= 2 else pmc_series[-7:]
    completed_30 = pmc_series[-31:-1] if len(pmc_series) >= 2 else pmc_series[-30:]
    steps_7_vals = [p["steps"] for p in completed_7 if p.get("steps") is not None and p["steps"] > 0]
    steps_30_vals = [p["steps"] for p in completed_30 if p.get("steps") is not None and p["steps"] > 0]
    latest_stress = next(
        (p["stress"] for p in reversed(pmc_series[-2:]) if p.get("stress") is not None),
        None,
    )
    latest_garmin_readiness = next(
        (p["readiness_garmin"] for p in reversed(pmc_series[-2:]) if p.get("readiness_garmin") is not None),
        None,
    )
    latest_resp = next(
        (p["respiration_avg"] for p in reversed(pmc_series[-3:]) if p.get("respiration_avg") is not None),
        None,
    )
    recent_14 = [
        {
            "date": a["date_key"],
            "name": a["name"],
            "category": a["category"],
            "dur_min": round((a.get("moving_time_s") or 0) / 60),
            "km": round((a.get("distance_m") or 0) / 1000, 1),
            "tss": round(a.get("tss") or 0),
            "if": round(a["intensity_factor"], 2) if a.get("intensity_factor") else None,
            "np_w": round(a["normalized_watts"]) if a.get("normalized_watts") else None,
            "avg_hr": round(a["avg_hr"]) if a.get("avg_hr") else None,
            "decoupling_pct": round(a["decoupling"], 1) if a.get("decoupling") is not None else None,
            "ef": round(a["efficiency_factor"], 2) if a.get("efficiency_factor") else None,
        }
        for a in activities[:14]
    ]

    return {
        "today": date.today().isoformat(),
        "athlete": {
            "name": athlete.get("name"),
            "ftp_w": athlete.get("ftp"),
            "weight_kg": athlete.get("weight_kg"),
            "w_per_kg": round(athlete.get("ftp", 250) / max(athlete.get("weight_kg", 75), 40), 2),
            "lthr_bpm": athlete.get("lthr"),
            "goal": athlete.get("goal"),
            "weekly_target_hours": athlete.get("weekly_target_hours"),
            "commute_one_way_km": athlete.get("commute_one_way_km"),
            "preferred_zwift_days": athlete.get("preferred_zwift_days"),
            "preferred_outdoor_days": athlete.get("preferred_outdoor_days"),
            "preferred_strength_days": athlete.get("preferred_strength_days"),
            "commute_days": athlete.get("commute_days"),
        },
        "current_form": {
            "ctl_fitness": latest.get("ctl"),
            "atl_fatigue": latest.get("atl"),
            "tsb_form": latest.get("tsb"),
            "ramp_rate_7d": latest.get("ramp_rate"),
            "acwr": latest.get("acwr"),
        },
        "readiness": {
            "score": readiness["score"],
            "status": readiness["status"],
            "label": readiness["label"],
            "hrv_7d_ms": readiness["hrv_7d_avg"],
            "hrv_baseline_ms": readiness["hrv_baseline_60d"],
            "hrv_z_score": readiness["hrv_z_score"],
            "rhr_latest": readiness["rhr_latest"],
            "rhr_baseline": readiness["rhr_baseline_30d"],
            "sleep_hours": readiness["sleep_latest_h"],
            "sleep_score": readiness.get("sleep_score"),
            "body_battery": readiness["body_battery"],
            "stress": latest_stress,
            "readiness_garmin": latest_garmin_readiness,
            "respiration_avg_brpm": latest_resp,
            "guardrails": readiness["guardrails"],
        },
        "daily_activity": {
            "today_steps": latest.get("steps"),
            "yesterday_steps": prev_day.get("steps"),
            "steps_7d_avg": round(mean(steps_7_vals)) if steps_7_vals else None,
            "steps_30d_avg": round(mean(steps_30_vals)) if steps_30_vals else None,
            "high_step_days_7d_10k_plus": sum(1 for v in steps_7_vals if v >= 10000),
            "today_active_kcal": latest.get("active_kcal"),
            "yesterday_active_kcal": prev_day.get("active_kcal"),
            "today_active_mins": latest.get("active_mins"),
            "yesterday_active_mins": prev_day.get("active_mins"),
            "yesterday_floors_ascended": prev_day.get("floors_ascended"),
        },
        "progression_levels_1_to_10": {p["zone"]: p["level"] for p in progression},
        "commute_load": {
            "last_7d_commute_tss": commute_stats["last_7d"]["commute_tss"],
            "last_7d_training_tss": commute_stats["last_7d"]["training_tss"],
            "commute_share_pct_7d": commute_stats["last_7d"]["commute_share_pct"],
            "avg_commute_if_7d": commute_stats["last_7d"]["avg_commute_if"],
            "creep_detected": commute_stats["creep_detected"],
            "creep_message": commute_stats["creep_message"],
        },
        "deterministic_recommendation": next_focus,
        "ftp_detection": (
            {
                "set_ftp_w": ftp_intelligence["set_ftp"],
                "detected_eftp_w": ftp_intelligence["detected_ftp"],
                "delta_w": ftp_intelligence["delta_w"],
                "peak_ftp_w": ftp_intelligence["peak_ftp"],
                "forecast_28d_w": ftp_intelligence["forecast_28d"],
                "forecast_56d_w": ftp_intelligence["forecast_56d"],
                "w_prime_kj": ftp_intelligence["w_prime_kj"],
                "verdict": ftp_intelligence["verdict_label"],
            }
            if ftp_intelligence
            else None
        ),
        "today_commute_advisory": commute_advisory,
        "upcoming_7d_plan": [
            {
                "date": d["date"],
                "day": d["day_name"],
                "commute": d["commute_advisory"]["headline"],
                "sessions": [f"{s['environment']}: {s['title']} ({s['duration_min']}m)" for s in d["sessions"]] or ["Rest / Commute Only"],
            }
            for d in (weekly_plan or [])
        ],
        "recent_14_rides": recent_14,
    }
