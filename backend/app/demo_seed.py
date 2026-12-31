from __future__ import annotations

import json
import math
import random
from datetime import date, timedelta
from typing import Any

from .commute_classifier import classify_activity
from .db import Database


def seed_demo_data(db: Database, days: int = 90) -> dict[str, Any]:
    """
    Seed a realistic 90-day Copenhagen bike-commuter + Zwift athlete dataset
    so the UI, PMC charts, Progression Levels, Commute Router, and live llama.cpp
    coaching can be explored immediately before entering Intervals.icu / Strava keys.
    """
    rng = random.Random(42)
    settings = db.get_all_settings()
    athlete = settings["athlete"]
    rules = settings["commute_rules"]
    ftp = float(athlete.get("ftp", 265))
    home_lat, home_lng = rules["home_lat"], rules["home_lng"]
    work_lat, work_lng = rules["work_lat"], rules["work_lng"]

    today = date.today()
    ctl = 44.0
    atl = 42.0

    zwift_templates = [
        ("Zwift - Sweet Spot 3×12 (Watopia)", 60, 0.84, 70, {"z1": 480, "z2": 660, "z3": 420, "z4": 1860, "z5": 180, "z6": 0}),
        ("Zwift - Threshold Over-Unders 3×12", 65, 0.87, 79, {"z1": 520, "z2": 720, "z3": 540, "z4": 1720, "z5": 400, "z6": 0}),
        ("Zwift - VO2max 5×4m Climb Portal", 58, 0.89, 77, {"z1": 600, "z2": 960, "z3": 360, "z4": 360, "z5": 1140, "z6": 60}),
        ("Zwift - Zone 2 Pacer Group (Coco)", 62, 0.70, 50, {"z1": 360, "z2": 2940, "z3": 360, "z4": 60, "z5": 0, "z6": 0}),
        ("Zwift - Tempo Torque 3×15", 66, 0.79, 66, {"z1": 420, "z2": 840, "z3": 2520, "z4": 180, "z5": 0, "z6": 0}),
    ]

    act_count = 0
    for i in range(days):
        d = today - timedelta(days=(days - 1 - i))
        dk = d.isoformat()
        wd = d.weekday()  # 0=Mon .. 6=Sun
        day_tss = 0.0

        # Weekday bike commutes (Mon-Thu always, Fri 75%)
        if wd < 4 or (wd == 4 and rng.random() < 0.75):
            # Intentionally create slight "commute intensity creep" in last 6 days so user sees the alert!
            is_recent_hot = (days - 1 - i) in (1, 2, 4)
            for leg, (title, hour, slat, slng, elat, elng) in enumerate([
                ("Morning Ride", "07:42:00", home_lat, home_lng, work_lat, work_lng),
                ("Evening Ride", "16:48:00", work_lat, work_lng, home_lat, home_lng),
            ]):
                # Occasional scenic extended commute home on a Thursday
                extended = (wd == 3 and leg == 1 and i in (days - 9, days - 23))
                dist_m = (21800 if extended else 11500) + rng.uniform(-350, 450)
                dur_s = int((dist_m / (7.6 if extended else 6.8)) + rng.uniform(-90, 120))
                if_val = (
                    round(rng.uniform(0.75, 0.80), 2)
                    if (is_recent_hot or extended)
                    else round(rng.uniform(0.61, 0.69), 2)
                )
                np_w = round(ftp * if_val)
                avg_w = round(np_w * rng.uniform(0.90, 0.95))
                tss = round((dur_s / 3600.0) * (if_val ** 2) * 100.0, 1)
                avg_hr = round(122 + if_val * 36 + rng.uniform(-3, 4))
                pzones = (
                    {"z1": int(dur_s * 0.20), "z2": int(dur_s * 0.40), "z3": int(dur_s * 0.30), "z4": int(dur_s * 0.10), "z5": 0, "z6": 0}
                    if (is_recent_hot or extended)
                    else {"z1": int(dur_s * 0.34), "z2": int(dur_s * 0.56), "z3": int(dur_s * 0.10), "z4": 0, "z5": 0, "z6": 0}
                )
                act = {
                    "id": f"demo:commute:{dk}:{leg}",
                    "external_id": f"demo-{dk}-{leg}",
                    "source": "GARMIN_CONNECT",
                    "start_date_local": f"{dk}T{hour}",
                    "date_key": dk,
                    "name": "Scenic Long Way Home" if extended else title,
                    "activity_type": "Ride",
                    "trainer": 0,
                    "distance_m": round(dist_m, 1),
                    "moving_time_s": dur_s,
                    "elapsed_time_s": dur_s + 140,
                    "elevation_m": round(dist_m / 180.0),
                    "avg_watts": avg_w,
                    "normalized_watts": np_w,
                    "max_watts": round(np_w * 2.1),
                    "avg_hr": avg_hr,
                    "max_hr": avg_hr + 21,
                    "tss": tss,
                    "intensity_factor": if_val,
                    "efficiency_factor": round(np_w / max(avg_hr, 100), 2),
                    "decoupling": round(rng.uniform(1.2, 4.4), 1),
                    "variability_index": round(np_w / max(avg_w, 80), 2),
                    "calories": round(avg_w * dur_s / 1000.0 * 3.6),
                    "start_lat": slat + rng.uniform(-0.0005, 0.0005),
                    "start_lng": slng + rng.uniform(-0.0005, 0.0005),
                    "end_lat": elat + rng.uniform(-0.0005, 0.0005),
                    "end_lng": elng + rng.uniform(-0.0005, 0.0005),
                    "gear_name": "Canyon Commuter Gravel",
                    "power_zones_json": json.dumps(pzones),
                    "hr_zones_json": None,
                    "is_demo": 1,
                }
                cls = classify_activity(act, rules, athlete, auto_upload_non_commutes=False)
                act.update(
                    {
                        "category": cls.category,
                        "category_auto": cls.category,
                        "category_override": 0,
                        "classification_reason": cls.reason,
                        "classification_confidence": cls.confidence,
                        "strava_status": cls.default_strava_status,
                    }
                )
                db.upsert_activity(act)
                day_tss += tss
                act_count += 1

        # Structured Zwift workouts on Tue & Thu evenings
        if wd in (1, 3) and i < days - 1:
            tpl = zwift_templates[(i // 3) % len(zwift_templates)]
            name, dur_m, if_val, base_tss, pzones = tpl
            dur_s = dur_m * 60
            if_adj = round(if_val + rng.uniform(-0.02, 0.02), 2)
            np_w = round(ftp * if_adj)
            avg_w = round(np_w * 0.94)
            tss = round(base_tss + rng.uniform(-4, 5), 1)
            avg_hr = round(132 + if_adj * 32 + rng.uniform(-3, 3))
            act = {
                "id": f"demo:zwift:{dk}",
                "external_id": f"zwift-{dk}",
                "source": "ZWIFT",
                "start_date_local": f"{dk}T19:30:00",
                "date_key": dk,
                "name": name,
                "activity_type": "VirtualRide",
                "trainer": 1,
                "distance_m": round(dur_m * 580.0),
                "moving_time_s": dur_s,
                "elapsed_time_s": dur_s,
                "elevation_m": round(dur_m * 7.5),
                "avg_watts": avg_w,
                "normalized_watts": np_w,
                "max_watts": round(ftp * 1.45),
                "avg_hr": avg_hr,
                "max_hr": min(184, avg_hr + 24),
                "tss": tss,
                "intensity_factor": if_adj,
                "efficiency_factor": round(np_w / max(avg_hr, 100), 2),
                "decoupling": round(rng.uniform(1.8, 5.6), 1),
                "variability_index": round(np_w / max(avg_w, 80), 2),
                "calories": round(avg_w * dur_s / 1000.0 * 3.6),
                "gear_name": "Wahoo KICKR Core",
                "power_zones_json": json.dumps(pzones),
                "strava_activity_id": f"strava-z-{i}",
                "is_demo": 1,
            }
            cls = classify_activity(act, rules, athlete, auto_upload_non_commutes=False)
            act.update(
                {
                    "category": cls.category,
                    "category_auto": cls.category,
                    "category_override": 0,
                    "classification_reason": cls.reason,
                    "classification_confidence": cls.confidence,
                    "strava_status": "already_on_strava",
                }
            )
            db.upsert_activity(act)
            day_tss += tss
            act_count += 1

        # Weekend outdoor training ride (Saturday or Sunday)
        if wd == 5 and rng.random() < 0.85:
            dur_s = int(rng.uniform(7200, 10800))
            dist_m = round(dur_s * rng.uniform(7.8, 8.6))
            if_val = round(rng.uniform(0.74, 0.81), 2)
            np_w = round(ftp * if_val)
            avg_w = round(np_w * 0.91)
            tss = round((dur_s / 3600.0) * (if_val ** 2) * 100.0, 1)
            avg_hr = round(128 + if_val * 34)
            pzones = {
                "z1": int(dur_s * 0.16),
                "z2": int(dur_s * 0.46),
                "z3": int(dur_s * 0.24),
                "z4": int(dur_s * 0.11),
                "z5": int(dur_s * 0.03),
                "z6": 0,
            }
            is_recent = (days - 1 - i) <= 10
            act = {
                "id": f"demo:outdoor:{dk}",
                "external_id": f"garmin-out-{dk}",
                "source": "GARMIN_CONNECT",
                "start_date_local": f"{dk}T09:15:00",
                "date_key": dk,
                "name": "Coastal Endurance & Tempo Loop",
                "activity_type": "Ride",
                "trainer": 0,
                "distance_m": dist_m,
                "moving_time_s": dur_s,
                "elapsed_time_s": dur_s + 420,
                "elevation_m": round(dist_m / 110.0),
                "avg_watts": avg_w,
                "normalized_watts": np_w,
                "max_watts": round(ftp * 1.95),
                "avg_hr": avg_hr,
                "max_hr": min(185, avg_hr + 26),
                "tss": tss,
                "intensity_factor": if_val,
                "efficiency_factor": round(np_w / max(avg_hr, 100), 2),
                "decoupling": round(rng.uniform(2.5, 6.2), 1),
                "variability_index": round(np_w / max(avg_w, 80), 2),
                "calories": round(avg_w * dur_s / 1000.0 * 3.6),
                "start_lat": home_lat,
                "start_lng": home_lng,
                "end_lat": home_lat,
                "end_lng": home_lng,
                "gear_name": "Canyon Ultimate CF SL",
                "power_zones_json": json.dumps(pzones),
                "strava_activity_id": None if is_recent else f"strava-out-{i}",
                "is_demo": 1,
            }
            cls = classify_activity(act, rules, athlete, auto_upload_non_commutes=False)
            act.update(
                {
                    "category": cls.category,
                    "category_auto": cls.category,
                    "category_override": 0,
                    "classification_reason": cls.reason,
                    "classification_confidence": cls.confidence,
                    "strava_status": "pending_review" if is_recent else "uploaded",
                }
            )
            db.upsert_activity(act)
            day_tss += tss
            act_count += 1

        # Update PMC & realistic Garmin wellness
        ctl = ctl + (day_tss - ctl) / 42.0
        atl = atl + (day_tss - atl) / 7.0
        tsb = ctl - atl

        fatigue_penalty = max(0.0, (-tsb - 6.0) * 0.35)
        hrv = round(64.0 + math.sin(i / 8.0) * 4.0 - fatigue_penalty + rng.uniform(-3.5, 3.5), 1)
        rhr = round(48.0 + fatigue_penalty * 0.25 + rng.uniform(-1.5, 1.5), 1)
        sleep_h = round(max(5.8, min(8.8, 7.45 + rng.uniform(-0.85, 0.75) + (0.4 if wd >= 5 else 0))), 2)
        sleep_score = round(min(96, max(54, sleep_h * 11.2 + rng.uniform(-4, 4))))
        body_battery = round(min(98, max(38, 78 - fatigue_penalty * 1.4 + (sleep_h - 7.0) * 9 + rng.uniform(-5, 5))))
        stress = round(min(48, max(16, 26 + fatigue_penalty * 0.7 + rng.uniform(-4, 5))))

        db.upsert_wellness(
            {
                "date_key": dk,
                "source": "demo_garmin",
                "ctl": round(ctl, 1),
                "atl": round(atl, 1),
                "tsb": round(tsb, 1),
                "resting_hr": rhr,
                "hrv": hrv,
                "sleep_secs": int(sleep_h * 3600),
                "sleep_score": sleep_score,
                "body_battery": body_battery,
                "stress": stress,
                "readiness_garmin": round(min(95, max(35, (sleep_score * 0.4 + body_battery * 0.4 + 20) - fatigue_penalty))),
                "weight_kg": round(74.4 - (i / days) * 0.6 + rng.uniform(-0.2, 0.2), 1),
                "steps": int(round(max(2800, 7400 + (2600 if wd >= 5 else 0) + rng.uniform(-2400, 3800)))),
                "active_kcal": round(max(180.0, 340.0 + day_tss * 5.2 + rng.uniform(-80, 140)), 1),
                "floors_ascended": round(max(1.0, 6.0 + rng.uniform(-4.0, 8.0)), 1),
                "active_mins": int(round(max(35, 95 + rng.uniform(-35, 65)))),
                "respiration_avg": round(13.2 + fatigue_penalty * 0.08 + rng.uniform(-0.6, 0.6), 1),
                "is_demo": 1,
            }
        )

    db.update_setting("demo_mode", True)
    return {"ok": True, "seeded_activities": act_count, "days": days}
