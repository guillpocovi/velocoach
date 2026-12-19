from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from app.commute_classifier import classify_activity
from app.config import DEFAULT_SETTINGS
from app.db import Database
from app.demo_seed import seed_demo_data
from app.physiology import (
    build_weekly_plan,
    compute_commute_advisory,
    compute_commute_analytics,
    compute_pmc_series,
    compute_progression_levels,
    compute_readiness,
)
from app.workouts import to_intervals_workout_text, to_zwo_xml, validate_custom_segments


def test_commute_classifier_rules():
    rules = DEFAULT_SETTINGS["commute_rules"]
    athlete = DEFAULT_SETTINGS["athlete"]

    # 1. Exact Home -> Work geofence ride -> commute, kept off Strava
    commute = classify_activity(
        {
            "source": "GARMIN_CONNECT",
            "name": "Morning Ride",
            "trainer": False,
            "distance_m": 11500,
            "start_lat": rules["home_lat"],
            "start_lng": rules["home_lng"],
            "end_lat": rules["work_lat"],
            "end_lng": rules["work_lng"],
            "intensity_factor": 0.66,
        },
        rules,
        athlete,
        auto_upload_non_commutes=True,
    )
    assert commute.category == "commute"
    assert commute.default_strava_status == "not_eligible"

    # 2. Scenic extended detour Home -> Work -> commute_extended (review before Strava)
    detour = classify_activity(
        {
            "source": "GARMIN_CONNECT",
            "name": "Evening Ride",
            "trainer": False,
            "distance_m": 24000,
            "start_lat": rules["work_lat"],
            "start_lng": rules["work_lng"],
            "end_lat": rules["home_lat"],
            "end_lng": rules["home_lng"],
            "intensity_factor": 0.78,
        },
        rules,
        athlete,
    )
    assert detour.category == "commute_extended"
    assert detour.default_strava_status == "pending_review"

    # 3. Zwift indoor session -> zwift, never commute
    zwift = classify_activity(
        {
            "source": "ZWIFT",
            "name": "Zwift - Sweet Spot 3x12",
            "trainer": True,
            "distance_m": 32000,
            "intensity_factor": 0.85,
        },
        rules,
        athlete,
    )
    assert zwift.category == "zwift"
    assert zwift.default_strava_status == "already_on_strava"

    # 4. Outdoor weekend loop -> training, eligible for Strava
    weekend = classify_activity(
        {
            "source": "GARMIN_CONNECT",
            "name": "Saturday Coastal Loop",
            "trainer": False,
            "distance_m": 78000,
            "start_lat": rules["home_lat"],
            "start_lng": rules["home_lng"],
            "end_lat": rules["home_lat"],
            "end_lng": rules["home_lng"],
            "intensity_factor": 0.79,
        },
        rules,
        athlete,
        auto_upload_non_commutes=True,
    )
    assert weekend.category == "training"
    assert weekend.default_strava_status == "queued"


def test_physiology_and_readiness_guardrails(tmp_path: Path):
    db = Database(tmp_path / "test.db")
    seed_demo_data(db, days=90)
    settings = db.get_all_settings()
    acts = db.list_activities(days=90)
    well = db.list_wellness(days=90)

    pmc = compute_pmc_series(acts, well, days=90)
    assert len(pmc) == 90
    assert pmc[-1]["ctl"] > 20

    readiness = compute_readiness(pmc, settings["athlete"])
    assert 10 <= readiness["score"] <= 99
    assert len(readiness["factors"]) == 4

    # Simulate sharp HRV drop + short sleep -> should trigger guardrails
    for p in pmc[-5:]:
        p["hrv"] = 38.0
    pmc[-1]["sleep_hours"] = 5.4
    pmc[-1]["tsb"] = -26.0
    suppressed = compute_readiness(pmc, settings["athlete"])
    assert suppressed["status"] in ("caution", "recover")
    assert any("HRV suppressed" in g for g in suppressed["guardrails"])

    prog = compute_progression_levels(acts, ftp=265)
    assert len(prog) == 6
    assert all(1.0 <= p["level"] <= 10.0 for p in prog)

    commute_stats = compute_commute_analytics(acts, settings["commute_rules"])
    assert commute_stats["last_28d"]["commute_count"] > 10
    assert commute_stats["commutes_kept_off_strava_28d"] > 10


def test_workout_validator_and_exporters():
    # Intentionally unsafe segment: 140% FTP for 20 minutes -> must clamp duration to <= 2m
    cleaned, dur, if_val, tss = validate_custom_segments(
        [
            {"label": "Warmup", "minutes": 10, "pct_ftp": 55, "pct_ftp_end": 75},
            {"label": "Impossible Effort", "minutes": 20, "pct_ftp": 140},
            {"label": "Cooldown", "minutes": 5, "pct_ftp": 55, "pct_ftp_end": 45},
        ]
    )
    assert cleaned[1]["minutes"] <= 2.0
    assert dur < 20
    assert 0.5 < if_val < 1.3
    assert tss > 5

    txt = to_intervals_workout_text("Test SS", "Desc", cleaned)
    assert "ramp 55%-75%" in txt

    xml = to_zwo_xml("Test SS", "Desc", cleaned)
    assert "<workout_file>" in xml
    assert "<SteadyState" in xml


def test_api_smoke(tmp_path: Path):
    import app.main as main_mod

    main_mod.db = Database(tmp_path / "api.db")
    seed_demo_data(main_mod.db, days=45)
    client = TestClient(main_mod.app)

    r = client.get("/api/dashboard")
    assert r.status_code == 200
    body = r.json()
    assert body["demo_mode"] is True
    assert len(body["progression"]) == 6
    assert body["recommended_workout"]["intervals_text"]

    # Check-in endpoint updates readiness
    ci = client.post("/api/checkin", json={"legs": 4, "energy": 4, "soreness": 2, "notes": "Fresh legs"})
    assert ci.status_code == 200
    assert ci.json()["ok"] is True

    # ZWO export works
    zwo = client.get("/api/workouts/lib-ss-3x12/zwo")
    assert zwo.status_code == 200
    assert "<workout_file>" in zwo.text
    assert body["commute_advisory"]["verdict"] in ("go", "caution", "skip", "rest_commute")
    assert len(body["weekly_plan"]) == 7


def test_commute_advisory_and_weekly_planner(tmp_path: Path):
    db = Database(tmp_path / "week.db")
    seed_demo_data(db, days=45)
    settings = db.get_all_settings()
    acts = db.list_activities(days=45)
    well = db.list_wellness(days=45)
    pmc = compute_pmc_series(acts, well, days=45)
    readiness = compute_readiness(pmc, settings["athlete"])
    prog = compute_progression_levels(acts, ftp=265)
    commute_stats = compute_commute_analytics(acts, settings["commute_rules"])

    # Low readiness -> explicit SKIP bike commute
    tired_readiness = {**readiness, "score": 44, "hrv_z_score": -1.6, "status": "recover"}
    skip_adv = compute_commute_advisory(
        tired_readiness, pmc, commute_stats, settings["athlete"], has_key_workout_today=True, is_commute_day=True
    )
    assert skip_adv["verdict"] == "skip"
    assert skip_adv["max_commute_watts"] == 0

    # Moderate readiness + key workout -> CAUTION (easy Z1 or skip)
    caution_readiness = {**readiness, "score": 66, "hrv_z_score": -0.7, "status": "ready"}
    caution_adv = compute_commute_advisory(
        caution_readiness, pmc, commute_stats, settings["athlete"], has_key_workout_today=True, is_commute_day=True
    )
    assert caution_adv["verdict"] == "caution"
    assert caution_adv["max_commute_watts"] < 170

    # Weekly planner produces 7 days with indoor Zwift, outdoor ride, and strength sessions
    plan = build_weekly_plan(settings, readiness, prog, commute_stats, pmc, [])
    assert len(plan) == 7
    envs = {s["environment"] for d in plan for s in d["sessions"]}
    assert "indoor" in envs
    assert "outdoor" in envs
    assert "strength" in envs


def test_history_and_commute_time_analytics(tmp_path: Path):
    import app.main as main_mod

    main_mod.db = Database(tmp_path / "hist.db")
    seed_demo_data(main_mod.db, days=90)
    client = TestClient(main_mod.app)

    r = client.get("/api/history?days=90")
    assert r.status_code == 200
    body = r.json()
    assert body["totals"]["total_km"] > 500
    assert len(body["weekly_series"]) >= 12
    assert len(body["bubble_weeks"]) == 10
    ca = body["commute_analytics"]
    assert ca["total_commutes"] > 50
    assert ca["avg_one_way_min"] is not None and 20 < ca["avg_one_way_min"] < 40
    assert ca["fastest"]["minutes"] <= ca["avg_one_way_min"]
    assert ca["morning"]["count"] > 20 and ca["evening"]["count"] > 20
    assert len(ca["trend"]) > 20


