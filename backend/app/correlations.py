"""Deterministic next-morning health & lifestyle correlation engine.

Joins daily lifestyle/health events, training activities (day D), and nightly
bedroom climate (night D -> D+1, keyed by wake-up morning D+1) against
next-morning Garmin/Intervals wellness outcomes (HRV, resting HR, sleep score,
sleep duration, Body Battery) stored in the same VeloCoach SQLite database.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

CANONICAL_EVENT_CATEGORIES: tuple[str, ...] = (
    "evening_weights",
    "morning_weights",
    "strength",
    "alcohol",
    "late_meal",
    "late_caffeine",
    "work_stress",
    "sauna",
    "illness",
    "supplement",
    "travel",
    "poor_sleep_env",
    "other",
)

OUTCOME_METRICS: tuple[tuple[str, str, str], ...] = (
    ("hrv", "HRV", "ms"),
    ("resting_hr", "RHR", "bpm"),
    ("sleep_score", "Sleep Score", "pts"),
    ("sleep_hours", "Sleep", "h"),
    ("body_battery", "Body Battery", "pts"),
)


def _mean(vals: list[float]) -> float | None:
    if not vals:
        return None
    return round(sum(vals) / len(vals), 2)


def _confidence_for(n: int) -> str:
    if n >= 6:
        return "solid"
    if n >= 3:
        return "preliminary"
    return "insufficient"


def _activity_hour(act: dict[str, Any]) -> int | None:
    raw = act.get("start_date_local") or ""
    if len(raw) >= 13 and raw[11:13].isdigit():
        return int(raw[11:13])
    return None


def _summarize_deltas(metrics_out: dict[str, dict[str, Any]], n: int, confidence: str) -> str:
    parts: list[str] = []
    for key, label, unit in (
        ("hrv", "HRV", "ms"),
        ("resting_hr", "RHR", "bpm"),
        ("sleep_score", "Sleep Score", ""),
        ("sleep_hours", "Sleep", "h"),
    ):
        m = metrics_out.get(key)
        if not m or m.get("delta") is None:
            continue
        delta = m["delta"]
        sign = "+" if delta > 0 else ""
        suffix = f" {unit}" if unit else ""
        parts.append(f"{label} {sign}{delta:.1f}{suffix}")
    if not parts:
        return f"n={n} ({confidence}) — not enough paired next-morning wellness data yet"
    return f"{', '.join(parts)} vs baseline (n={n}, {confidence})"


def _evaluate_factor(
    *,
    factor: str,
    kind: str,
    label: str,
    matched_mornings: list[dict[str, Any]],
    all_mornings: list[dict[str, Any]],
    matched_source_dates: list[str],
) -> dict[str, Any]:
    matched_keys = {m["date"] for m in matched_mornings}
    baseline_mornings = [m for m in all_mornings if m["date"] not in matched_keys]

    metrics_out: dict[str, dict[str, Any]] = {}
    for key, _, _ in OUTCOME_METRICS:
        with_vals = [float(m[key]) for m in matched_mornings if m.get(key) is not None]
        base_vals = [float(m[key]) for m in baseline_mornings if m.get(key) is not None]
        avg_w = _mean(with_vals)
        avg_b = _mean(base_vals)
        delta = round(avg_w - avg_b, 2) if (avg_w is not None and avg_b is not None) else None
        metrics_out[key] = {
            "avg": avg_w,
            "baseline_avg": avg_b,
            "delta": delta,
            "n": len(with_vals),
        }

    n = len(matched_mornings)
    confidence = _confidence_for(n)
    return {
        "factor": factor,
        "kind": kind,
        "label": label,
        "sample_nights": n,
        "baseline_nights": len(baseline_mornings),
        "confidence": confidence,
        "recent_dates": sorted(set(matched_source_dates), reverse=True)[:5],
        "metrics": metrics_out,
        "summary": _summarize_deltas(metrics_out, n, confidence),
    }


def compute_health_correlations(
    wellness_rows: list[dict[str, Any]],
    activities: list[dict[str, Any]],
    health_events: list[dict[str, Any]],
    bedroom_climate_rows: list[dict[str, Any]] | None = None,
    days: int = 90,
) -> dict[str, Any]:
    """Compute deterministic next-morning wellness deltas for logged events, training load, and bedroom climate.

    Alignment convention:
    - An event or activity on day D is evaluated against wake-up morning D+1's wellness row.
    - A bedroom_climate row keyed by wake-up morning M (night M-1 -> M) is evaluated against morning M's wellness row.
    """
    bedroom_climate_rows = bedroom_climate_rows or []

    # 1. Normalize wellness mornings that have at least one physiological outcome
    mornings: list[dict[str, Any]] = []
    morning_by_date: dict[str, dict[str, Any]] = {}
    steps_by_day: dict[str, int] = {}
    for w in wellness_rows:
        dk = w.get("date_key")
        if not dk:
            continue
        if w.get("steps") is not None:
            try:
                st = int(w["steps"])
                if st > 0:
                    steps_by_day[dk] = st
            except (TypeError, ValueError):
                pass
        sleep_h = round(w["sleep_secs"] / 3600.0, 2) if w.get("sleep_secs") else None
        rec = {
            "date": dk,
            "hrv": w.get("hrv"),
            "resting_hr": w.get("resting_hr"),
            "sleep_score": w.get("sleep_score"),
            "sleep_hours": sleep_h,
            "body_battery": w.get("body_battery"),
            "stress": w.get("stress"),
        }
        if any(rec[k] is not None for k, _, _ in OUTCOME_METRICS):
            mornings.append(rec)
            morning_by_date[dk] = rec

    mornings.sort(key=lambda r: r["date"])

    # 2. Index activities by day D
    tss_by_day: dict[str, float] = {}
    strength_days: set[str] = set()
    evening_ride_days: set[str] = set()
    for a in activities:
        dk = a.get("date_key")
        if not dk:
            continue
        tss_by_day[dk] = tss_by_day.get(dk, 0.0) + float(a.get("tss") or 0.0)
        cat = (a.get("category") or "").lower()
        atype = (a.get("activity_type") or "").lower()
        if cat == "strength" or atype == "weighttraining":
            strength_days.add(dk)
        else:
            hr = _activity_hour(a)
            if hr is not None and hr >= 18:
                evening_ride_days.add(dk)

    # 3. Index health_events by category -> set of event days D
    events_by_category: dict[str, list[dict[str, Any]]] = {}
    pending_events: list[dict[str, Any]] = []
    for ev in health_events:
        cat = ev["category"]
        events_by_category.setdefault(cat, []).append(ev)
        try:
            next_morning_dk = (date.fromisoformat(ev["date_key"]) + timedelta(days=1)).isoformat()
        except ValueError:
            continue
        if next_morning_dk not in morning_by_date:
            pending_events.append(
                {
                    "id": ev["id"],
                    "date_key": ev["date_key"],
                    "category": cat,
                    "detail": ev.get("detail", ""),
                    "awaiting_morning": next_morning_dk,
                }
            )

    # 4. Evaluate logged health_event categories (day D -> morning D+1)
    logged_factors: list[dict[str, Any]] = []
    for cat, evs in sorted(events_by_category.items()):
        matched: list[dict[str, Any]] = []
        matched_dates: list[str] = []
        seen_mornings: set[str] = set()
        for ev in evs:
            try:
                next_dk = (date.fromisoformat(ev["date_key"]) + timedelta(days=1)).isoformat()
            except ValueError:
                continue
            if next_dk in morning_by_date and next_dk not in seen_mornings:
                seen_mornings.add(next_dk)
                matched.append(morning_by_date[next_dk])
                matched_dates.append(ev["date_key"])
        logged_factors.append(
            _evaluate_factor(
                factor=cat,
                kind="logged_event",
                label=cat.replace("_", " ").title(),
                matched_mornings=matched,
                all_mornings=mornings,
                matched_source_dates=matched_dates,
            )
        )

    # 5. Evaluate automatic activity/load factors (day D -> morning D+1)
    auto_specs: list[tuple[str, str, list[dict[str, Any]], list[str]]] = []
    high_tss_m: list[dict[str, Any]] = []
    high_tss_d: list[str] = []
    mod_tss_m: list[dict[str, Any]] = []
    mod_tss_d: list[str] = []
    rest_m: list[dict[str, Any]] = []
    rest_d: list[str] = []
    str_m: list[dict[str, Any]] = []
    str_d: list[str] = []
    eve_ride_m: list[dict[str, Any]] = []
    eve_ride_d: list[str] = []
    high_steps_m: list[dict[str, Any]] = []
    high_steps_d: list[str] = []
    mod_steps_m: list[dict[str, Any]] = []
    mod_steps_d: list[str] = []
    low_steps_m: list[dict[str, Any]] = []
    low_steps_d: list[str] = []

    for m in mornings:
        try:
            prev_dk = (date.fromisoformat(m["date"]) - timedelta(days=1)).isoformat()
        except ValueError:
            continue
        prev_tss = tss_by_day.get(prev_dk, 0.0)
        if prev_tss >= 100.0:
            high_tss_m.append(m)
            high_tss_d.append(prev_dk)
        elif prev_tss >= 50.0:
            mod_tss_m.append(m)
            mod_tss_d.append(prev_dk)
        else:
            rest_m.append(m)
            rest_d.append(prev_dk)
        if prev_dk in strength_days:
            str_m.append(m)
            str_d.append(prev_dk)
        if prev_dk in evening_ride_days:
            eve_ride_m.append(m)
            eve_ride_d.append(prev_dk)
        prev_steps = steps_by_day.get(prev_dk)
        if prev_steps is not None:
            if prev_steps >= 12000:
                high_steps_m.append(m)
                high_steps_d.append(prev_dk)
            elif prev_steps >= 8000:
                mod_steps_m.append(m)
                mod_steps_d.append(prev_dk)
            elif prev_steps < 5000:
                low_steps_m.append(m)
                low_steps_d.append(prev_dk)

    auto_specs.extend(
        [
            ("high_load_100plus_tss", "High Training Load (>=100 TSS)", high_tss_m, high_tss_d),
            ("moderate_load_50_99_tss", "Moderate Training Load (50-99 TSS)", mod_tss_m, mod_tss_d),
            ("low_load_or_rest_lt50_tss", "Easy / Rest Day (<50 TSS)", rest_m, rest_d),
            ("recorded_strength_session", "Recorded Strength Activity", str_m, str_d),
            ("evening_ride_after_18h", "Evening Ride (Start >=18:00)", eve_ride_m, eve_ride_d),
            ("high_steps_12k_plus", "High-Step Day (>=12,000 steps)", high_steps_m, high_steps_d),
            ("moderate_steps_8k_12k", "Active Walking Day (8,000-11,999 steps)", mod_steps_m, mod_steps_d),
            ("low_steps_lt_5k", "Low-Step / Sedentary Day (<5,000 steps)", low_steps_m, low_steps_d),
        ]
    )

    automatic_factors: list[dict[str, Any]] = []
    for key, label, matched_m, matched_d in auto_specs:
        if matched_m:
            automatic_factors.append(
                _evaluate_factor(
                    factor=key,
                    kind="activity_load",
                    label=label,
                    matched_mornings=matched_m,
                    all_mornings=mornings,
                    matched_source_dates=matched_d,
                )
            )

    # 6. Evaluate bedroom climate factors (wake-up morning M -> wellness morning M)
    bedroom_by_date = {r["date_key"]: r for r in bedroom_climate_rows if r.get("date_key")}
    bedroom_factors: list[dict[str, Any]] = []
    if bedroom_by_date:
        warm_m: list[dict[str, Any]] = []
        warm_d: list[str] = []
        cool_m: list[dict[str, Any]] = []
        cool_d: list[str] = []
        pm25_m: list[dict[str, Any]] = []
        pm25_d: list[str] = []
        paired_mornings = [m for m in mornings if m["date"] in bedroom_by_date]
        for m in paired_mornings:
            bc = bedroom_by_date[m["date"]]
            t_avg = bc.get("temp_avg_c")
            if t_avg is not None:
                if float(t_avg) > 20.0:
                    warm_m.append(m)
                    warm_d.append(m["date"])
                elif float(t_avg) <= 19.0:
                    cool_m.append(m)
                    cool_d.append(m["date"])
            pm = bc.get("pm25_avg")
            if pm is not None and float(pm) > 12.0:
                pm25_m.append(m)
                pm25_d.append(m["date"])

        for key, label, matched_m, matched_d in (
            ("warm_bedroom_gt_20c", "Warm Bedroom (>20°C avg)", warm_m, warm_d),
            ("cool_bedroom_le_19c", "Cool Bedroom (<=19°C avg)", cool_m, cool_d),
            ("elevated_bedroom_pm25", "Elevated Bedroom PM2.5 (>12 µg/m³)", pm25_m, pm25_d),
        ):
            if matched_m:
                bedroom_factors.append(
                    _evaluate_factor(
                        factor=key,
                        kind="bedroom_climate",
                        label=label,
                        matched_mornings=matched_m,
                        all_mornings=paired_mornings,
                        matched_source_dates=matched_d,
                    )
                )

    overall_baseline = {
        key: _mean([float(m[key]) for m in mornings if m.get(key) is not None])
        for key, _, _ in OUTCOME_METRICS
    }

    return {
        "days": days,
        "wellness_nights_analyzed": len(mornings),
        "total_health_events": len(health_events),
        "bedroom_climate_nights": len(bedroom_by_date),
        "overall_baseline": overall_baseline,
        "logged_event_factors": logged_factors,
        "activity_load_factors": automatic_factors,
        "bedroom_climate_factors": bedroom_factors,
        "pending_events_awaiting_next_morning": pending_events[:20],
        "confidence_legend": {
            "insufficient": "< 3 paired nights (track more before drawing conclusions)",
            "preliminary": "3-5 paired nights (early signal)",
            "solid": ">= 6 paired nights (reliable personal pattern)",
        },
    }
