from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from app.correlations import compute_health_correlations
from app.db import Database


def test_health_events_and_bedroom_climate_crud(tmp_path: Path):
    import app.main as main_mod

    db = Database(tmp_path / "events.db")
    db.update_setting("demo_mode", False)
    main_mod.db = db
    client = TestClient(main_mod.app)

    d_back = (date.today() - timedelta(days=3)).isoformat()
    d_today = date.today().isoformat()

    # Multiple events on the same backdated day without overwriting
    r1 = client.post(
        "/api/health-events",
        json={
            "date_key": d_back,
            "category": "Evening Weights",
            "detail": "45m upper body dumbbells",
            "time_of_day": "20:30",
            "intensity": 4,
        },
    )
    assert r1.status_code == 200
    e1 = r1.json()["event"]
    assert e1["category"] == "evening_weights"
    assert e1["date_key"] == d_back

    r2 = client.post(
        "/api/health-events",
        json={
            "date_key": d_back,
            "category": "alcohol",
            "detail": "2 glasses red wine with dinner",
            "time_of_day": "21:00",
            "intensity": 2,
        },
    )
    assert r2.status_code == 200
    e2 = r2.json()["event"]
    assert e2["id"] != e1["id"]

    # Default date_key -> today
    r3 = client.post("/api/health-events", json={"category": "sauna", "detail": "20 min sauna"})
    assert r3.status_code == 200
    assert r3.json()["event"]["date_key"] == d_today

    # Filter by category
    listed = client.get("/api/health-events?days=30&category=evening_weights").json()
    assert listed["count"] == 1
    assert listed["events"][0]["id"] == e1["id"]

    # Bedroom climate upsert + GET
    bc = client.post(
        "/api/bedroom-climate",
        json={
            "date_key": d_today,
            "temp_avg_c": 21.4,
            "temp_min_c": 20.8,
            "temp_max_c": 22.1,
            "humidity_avg_pct": 54.0,
            "pm25_avg": 6.5,
        },
    )
    assert bc.status_code == 200
    assert bc.json()["bedroom_climate"]["temp_avg_c"] == 21.4

    # Seed matching wellness rows and confirm /api/wellness includes events & bedroom climate
    db.upsert_wellness(
        {
            "date_key": d_back,
            "source": "garmin",
            "hrv": 60.0,
            "resting_hr": 45.0,
            "sleep_secs": 28800,
            "sleep_score": 84.0,
            "body_battery": 75.0,
            "is_demo": 0,
        }
    )
    db.upsert_wellness(
        {
            "date_key": d_today,
            "source": "garmin",
            "hrv": 52.0,
            "resting_hr": 48.0,
            "sleep_secs": 25200,
            "sleep_score": 71.0,
            "body_battery": 58.0,
            "is_demo": 0,
        }
    )

    well = client.get("/api/wellness?days=14").json()
    by_day = {row["date"]: row for row in well["daily"]}
    assert len(by_day[d_back]["health_events"]) == 2
    assert by_day[d_today]["bedroom_climate"]["temp_avg_c"] == 21.4
    assert well["summary"]["health_events_count"] == 3
    assert well["summary"]["bedroom_climate_nights"] == 1

    # Delete event + 404 on repeat delete
    del_ok = client.delete(f"/api/health-events/{e2['id']}")
    assert del_ok.status_code == 200
    del_missing = client.delete(f"/api/health-events/{e2['id']}")
    assert del_missing.status_code == 404


def test_next_morning_correlation_math(tmp_path: Path):
    import app.main as main_mod

    db = Database(tmp_path / "corr.db")
    db.update_setting("demo_mode", False)
    main_mod.db = db
    client = TestClient(main_mod.app)

    today = date.today()
    # Build 12 consecutive mornings: days_ago = 12 .. 1 (plus today as pending event day)
    # Normal mornings: HRV=64, RHR=44, sleep_score=86, sleep=8.0h, BB=80
    # Evenings with weights on day D -> NEXT MORNING D+1 has HRV=54 (-10), RHR=47 (+3), sleep_score=74 (-12), sleep=7.0h (-1h), BB=65 (-15)
    weight_event_days = {
        (today - timedelta(days=10)).isoformat(),
        (today - timedelta(days=7)).isoformat(),
        (today - timedelta(days=4)).isoformat(),
        (today - timedelta(days=2)).isoformat(),
    }
    affected_mornings = {
        (date.fromisoformat(d) + timedelta(days=1)).isoformat() for d in weight_event_days
    }

    for offset in range(12, 0, -1):
        m_dk = (today - timedelta(days=offset)).isoformat()
        is_post_weights = m_dk in affected_mornings
        db.upsert_wellness(
            {
                "date_key": m_dk,
                "source": "garmin",
                "hrv": 54.0 if is_post_weights else 64.0,
                "resting_hr": 47.0 if is_post_weights else 44.0,
                "sleep_secs": int((7.0 if is_post_weights else 8.0) * 3600),
                "sleep_score": 74.0 if is_post_weights else 86.0,
                "body_battery": 65.0 if is_post_weights else 80.0,
                "is_demo": 0,
            }
        )
        # Bedroom climate: warm >20C on 3 of the non-weight nights, cool <=19C otherwise
        db.upsert_bedroom_climate(
            {
                "date_key": m_dk,
                "temp_avg_c": 21.2 if offset in (12, 11, 8) else 18.2,
                "humidity_avg_pct": 50.0,
                "pm25_avg": 5.0,
            }
        )

    for ev_day in sorted(weight_event_days):
        db.add_health_event(ev_day, "evening_weights", detail="Upper body weights", time_of_day="20:30", intensity=4)

    # Duplicate evening_weights on one of those days should NOT double-count that morning
    db.add_health_event(sorted(weight_event_days)[0], "evening_weights", detail="Core finisher", time_of_day="21:15")

    # Add a pending event today (no tomorrow morning wellness yet)
    db.add_health_event(today.isoformat(), "alcohol", detail="1 beer")

    # Add an evening ride (>=18:00) with 120 TSS on day today-5 -> affects morning today-4
    ride_day = (today - timedelta(days=5)).isoformat()
    db.upsert_activity(
        {
            "id": "icu:eve-ride-1",
            "external_id": "eve-ride-1",
            "source": "ZWIFT",
            "start_date_local": f"{ride_day}T19:15:00",
            "date_key": ride_day,
            "name": "Zwift Threshold",
            "activity_type": "VirtualRide",
            "category": "zwift",
            "category_auto": "zwift",
            "category_override": 0,
            "classification_reason": "test",
            "classification_confidence": 1.0,
            "trainer": 1,
            "distance_m": 32000,
            "moving_time_s": 3600,
            "elapsed_time_s": 3600,
            "elevation_m": 400,
            "tss": 120.0,
            "strava_status": "already_on_strava",
            "is_demo": 0,
        }
    )

    resp = client.get("/api/wellness/correlations?days=30")
    assert resp.status_code == 200
    data = resp.json()
    assert data["wellness_nights_analyzed"] == 12
    assert data["bedroom_climate_nights"] == 12

    by_logged = {f["factor"]: f for f in data["logged_event_factors"]}
    ew = by_logged["evening_weights"]
    assert ew["sample_nights"] == 4
    assert ew["baseline_nights"] == 8
    assert ew["confidence"] == "preliminary"
    assert ew["metrics"]["hrv"]["avg"] == 54.0
    assert ew["metrics"]["hrv"]["baseline_avg"] == 64.0
    assert ew["metrics"]["hrv"]["delta"] == -10.0
    assert ew["metrics"]["resting_hr"]["delta"] == 3.0
    assert ew["metrics"]["sleep_score"]["delta"] == -12.0
    assert ew["metrics"]["sleep_hours"]["delta"] == -1.0
    assert ew["metrics"]["body_battery"]["delta"] == -15.0

    # Pending alcohol event from today is surfaced cleanly
    assert len(data["pending_events_awaiting_next_morning"]) == 1
    assert data["pending_events_awaiting_next_morning"][0]["category"] == "alcohol"

    # Automatic activity factors include high_load_100plus_tss and evening_ride_after_18h
    by_auto = {f["factor"]: f for f in data["activity_load_factors"]}
    assert by_auto["high_load_100plus_tss"]["sample_nights"] == 1
    assert by_auto["high_load_100plus_tss"]["confidence"] == "insufficient"
    assert by_auto["evening_ride_after_18h"]["sample_nights"] == 1

    # Bedroom climate factors detected
    by_bed = {f["factor"]: f for f in data["bedroom_climate_factors"]}
    assert by_bed["warm_bedroom_gt_20c"]["sample_nights"] == 3
    assert by_bed["warm_bedroom_gt_20c"]["confidence"] == "preliminary"
    assert by_bed["cool_bedroom_le_19c"]["sample_nights"] == 9
    assert by_bed["cool_bedroom_le_19c"]["confidence"] == "solid"


def test_correlations_handles_empty_db():
    res = compute_health_correlations([], [], [], [], days=90)
    assert res["wellness_nights_analyzed"] == 0
    assert res["logged_event_factors"] == []
    assert res["activity_load_factors"] == []
    assert res["bedroom_climate_factors"] == []


def test_notification_record_dedup_and_fit_decompress(tmp_path: Path):
    import gzip
    import app.main as main_mod

    db = Database(tmp_path / "notif_fit.db")
    db.update_setting("demo_mode", False)
    main_mod.db = db
    client = TestClient(main_mod.app)

    # Initially not sent
    r0 = client.get("/api/notifications/sent?kind=telegram_post_ride")
    assert r0.status_code == 200
    assert r0.json()["ref_keys"] == []

    # Record delivery
    rec = client.post(
        "/api/notifications/record",
        json={
            "kind": "telegram_post_ride",
            "ref_key": "icu:test-1",
            "title": "Post-Ride: Test Ride",
            "message": "Great ride!",
            "status": "sent",
        },
    )
    assert rec.status_code == 200
    assert rec.json()["ok"] is True

    r1 = client.get("/api/notifications/sent?kind=telegram_post_ride")
    assert r1.json()["ref_keys"] == ["icu:test-1"]
    r2 = client.get("/api/notifications/sent?kind=telegram_post_ride&ref_key=icu:test-1")
    assert r2.json()["sent"] is True

    # Cached .fit.gz file decompresses cleanly when ?decompress=true
    raw_fit = b".FIT_BINARY_HEADER_PAYLOAD_123456"
    gz_path = tmp_path / "test-1.fit.gz"
    gz_path.write_bytes(gzip.compress(raw_fit))
    db.upsert_activity(
        {
            "id": "icu:test-1",
            "external_id": "test-1",
            "source": "GARMIN_CONNECT",
            "start_date_local": "2026-12-25T10:00:00",
            "date_key": "2026-12-25",
            "name": "Christmas Mountain Loop",
            "activity_type": "Ride",
            "category": "training",
            "category_auto": "training",
            "category_override": 0,
            "classification_reason": "test",
            "classification_confidence": 0.9,
            "trainer": 0,
            "distance_m": 45000,
            "moving_time_s": 5400,
            "elapsed_time_s": 5600,
            "elevation_m": 850,
            "tss": 110.0,
            "strava_status": "pending_review",
            "fit_cached_path": str(gz_path),
            "is_demo": 0,
        }
    )

    fit_gz = client.get("/api/activities/icu:test-1/fit")
    assert fit_gz.status_code == 200
    assert fit_gz.content[:2] == b"\x1f\x8b"
    assert ".fit.gz" in fit_gz.headers["content-disposition"]

    fit_raw = client.get("/api/activities/icu:test-1/fit?decompress=true")
    assert fit_raw.status_code == 200
    assert fit_raw.content == raw_fit
    assert "2026-12-25_Christmas_Mountain_Loop.fit\"" in fit_raw.headers["content-disposition"]


def test_readiness_sleep_and_hrv_date_freshness(tmp_path: Path):
    from app.physiology import compute_pmc_series, compute_readiness

    db = Database(tmp_path / "fresh.db")
    db.update_setting("demo_mode", False)
    today = date.today()
    yest = (today - timedelta(days=1)).isoformat()

    # Only yesterday's sleep & HRV exist -> today must be flagged sleep_is_today=False
    db.upsert_wellness(
        {
            "date_key": yest,
            "source": "garmin",
            "hrv": 58.0,
            "resting_hr": 45.0,
            "sleep_secs": int(8.5 * 3600),
            "sleep_score": 84.0,
            "body_battery": 75.0,
            "is_demo": 0,
        }
    )
    pmc = compute_pmc_series([], db.list_wellness(days=14), days=14)
    r_stale = compute_readiness(pmc, db.get_setting("athlete"))
    assert r_stale["as_of_date"] == today.isoformat()
    assert r_stale["sleep_date"] == yest
    assert r_stale["sleep_is_today"] is False
    assert r_stale["hrv_is_today"] is False
    sleep_factor = next(f for f in r_stale["factors"] if f["name"] == "Sleep")
    assert "today not synced yet" in sleep_factor["detail"]

    # Once today's sleep & HRV arrive -> sleep_is_today=True
    db.upsert_wellness(
        {
            "date_key": today.isoformat(),
            "source": "garmin",
            "hrv": 61.0,
            "resting_hr": 44.0,
            "sleep_secs": int(9.2 * 3600),
            "sleep_score": 88.0,
            "body_battery": 85.0,
            "is_demo": 0,
        }
    )
    pmc2 = compute_pmc_series([], db.list_wellness(days=14), days=14)
    r_fresh = compute_readiness(pmc2, db.get_setting("athlete"))
    assert r_fresh["sleep_date"] == today.isoformat()
    assert r_fresh["sleep_is_today"] is True
    assert r_fresh["hrv_is_today"] is True
    assert r_fresh["sleep_latest_h"] == 9.2


def test_wellness_activity_stats_migration_backfill_and_correlations(tmp_path: Path):
    import json
    import sqlite3
    import app.main as main_mod
    from app.physiology import (
        build_coach_context,
        compute_commute_analytics,
        compute_pmc_series,
        compute_progression_levels,
        compute_readiness,
        recommend_next_focus,
    )

    db_path = tmp_path / "legacy_wellness.db"
    today = date.today()
    d_garmin = (today - timedelta(days=2)).isoformat()
    d_intervals = (today - timedelta(days=1)).isoformat()
    d_today = today.isoformat()

    # 1. Create a legacy wellness table WITHOUT the 5 new columns + seed raw_json rows
    conn = sqlite3.connect(str(db_path))
    conn.execute(
        """
        CREATE TABLE wellness (
            date_key TEXT PRIMARY KEY,
            source TEXT NOT NULL DEFAULT 'intervals',
            ctl REAL, atl REAL, tsb REAL, ramp_rate REAL,
            resting_hr REAL, hrv REAL, hrv_sdnn REAL,
            sleep_secs INTEGER, sleep_score REAL, body_battery REAL,
            stress REAL, readiness_garmin REAL, weight_kg REAL,
            subjective_legs INTEGER, subjective_energy INTEGER, subjective_soreness INTEGER,
            notes TEXT, raw_json TEXT, is_demo INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO wellness (date_key, source, resting_hr, hrv, sleep_secs, sleep_score, body_battery, stress, raw_json, is_demo, updated_at)
        VALUES (?, 'garmin_direct', 44, 62, 28800, 84, 78, 32, ?, 0, '2026-12-29T08:00:00Z')
        """,
        (
            d_garmin,
            json.dumps(
                {
                    "stats": {
                        "totalSteps": 14250,
                        "activeKilocalories": 512.5,
                        "floorsAscended": 11.0,
                        "activeSeconds": 7200,
                        "highlyActiveSeconds": 1800,
                        "avgWakingRespirationValue": 13.4,
                    }
                }
            ),
        ),
    )
    conn.execute(
        """
        INSERT INTO wellness (date_key, source, resting_hr, hrv, sleep_secs, sleep_score, body_battery, stress, raw_json, is_demo, updated_at)
        VALUES (?, 'intervals', 46, 54, 25200, 74, 64, 38, ?, 0, '2026-12-30T08:00:00Z')
        """,
        (
            d_intervals,
            json.dumps({"id": d_intervals, "steps": 9400, "respiration": 14.1}),
        ),
    )
    conn.commit()
    conn.close()

    # 2. Initialize Database -> must migrate columns AND backfill both rows from raw_json
    db = Database(db_path)
    db.update_setting("demo_mode", False)
    rows_by_day = {r["date_key"]: r for r in db.list_wellness(days=14)}

    assert rows_by_day[d_garmin]["steps"] == 14250
    assert rows_by_day[d_garmin]["active_kcal"] == 512.5
    assert rows_by_day[d_garmin]["floors_ascended"] == 11.0
    assert rows_by_day[d_garmin]["active_mins"] == 150
    assert rows_by_day[d_garmin]["respiration_avg"] == 13.4

    assert rows_by_day[d_intervals]["steps"] == 9400
    assert rows_by_day[d_intervals]["respiration_avg"] == 14.1

    # 3. Stale lower step count from Intervals must NOT overwrite higher Garmin step count
    db.upsert_wellness({"date_key": d_garmin, "source": "intervals", "steps": 11000, "is_demo": 0})
    rows_after = {r["date_key"]: r for r in db.list_wellness(days=14)}
    assert rows_after[d_garmin]["steps"] == 14250
    # Higher step count DOES advance it
    db.upsert_wellness({"date_key": d_garmin, "source": "garmin_direct", "steps": 15100, "is_demo": 0})
    rows_after2 = {r["date_key"]: r for r in db.list_wellness(days=14)}
    assert rows_after2[d_garmin]["steps"] == 15100

    # Add today's row + low-step baseline days so step correlations fire cleanly
    db.upsert_wellness(
        {
            "date_key": d_today,
            "source": "garmin_direct",
            "resting_hr": 45.0,
            "hrv": 58.0,
            "sleep_secs": 27000,
            "sleep_score": 80.0,
            "body_battery": 76.0,
            "stress": 25.0,
            "readiness_garmin": 79.0,
            "steps": 3200,
            "active_kcal": 180.0,
            "active_mins": 42,
            "respiration_avg": 13.2,
            "is_demo": 0,
        }
    )
    for offset in (5, 4, 3):
        dk = (today - timedelta(days=offset)).isoformat()
        db.upsert_wellness(
            {
                "date_key": dk,
                "source": "garmin_direct",
                "resting_hr": 43.0,
                "hrv": 65.0,
                "sleep_secs": 29000,
                "sleep_score": 88.0,
                "body_battery": 84.0,
                "steps": 3800,
                "is_demo": 0,
            }
        )

    main_mod.db = db
    client = TestClient(main_mod.app)

    # 4. /api/wellness exposes steps + new stats and summary averages
    well = client.get("/api/wellness?days=14").json()
    by_day = {d["date"]: d for d in well["daily"]}
    assert by_day[d_garmin]["steps"] == 15100
    assert by_day[d_garmin]["active_kcal"] == 512.5
    assert by_day[d_garmin]["floors_ascended"] == 11.0
    assert by_day[d_garmin]["active_mins"] == 150
    assert by_day[d_garmin]["respiration_avg"] == 13.4
    assert well["summary"]["window_avg"]["steps"] is not None

    # 5. /api/wellness/correlations computes step-bucket next-morning factors
    corr = client.get("/api/wellness/correlations?days=30").json()
    auto_map = {f["factor"]: f for f in corr["activity_load_factors"]}
    assert "high_steps_12k_plus" in auto_map
    assert auto_map["high_steps_12k_plus"]["sample_nights"] == 1
    assert auto_map["high_steps_12k_plus"]["metrics"]["hrv"]["avg"] == 54.0
    assert "moderate_steps_8k_12k" in auto_map
    assert "low_steps_lt_5k" in auto_map

    # 6. build_coach_context surfaces daily_activity + stress/respiration for briefings
    settings = db.get_all_settings()
    pmc = compute_pmc_series([], db.list_wellness(days=30), days=30)
    readiness = compute_readiness(pmc, settings["athlete"])
    prog = compute_progression_levels([], ftp=250)
    c_stats = compute_commute_analytics([], settings["commute_rules"])
    nf = recommend_next_focus(readiness, prog, c_stats, pmc)
    ctx = build_coach_context(settings, [], pmc, readiness, prog, c_stats, nf)

    assert ctx["daily_activity"]["today_steps"] == 3200
    assert ctx["daily_activity"]["yesterday_steps"] == 9400
    assert ctx["daily_activity"]["high_step_days_7d_10k_plus"] == 1
    assert ctx["daily_activity"]["steps_7d_avg"] is not None
    assert ctx["readiness"]["stress"] == 25.0
    assert ctx["readiness"]["readiness_garmin"] == 79.0
    assert ctx["readiness"]["respiration_avg_brpm"] == 13.2
