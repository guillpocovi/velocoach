from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in meters between two WGS84 coordinates."""
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@dataclass
class ClassificationResult:
    category: str  # 'commute', 'commute_extended', 'zwift', 'training', 'recovery'
    confidence: float
    reason: str
    default_strava_status: str  # 'not_eligible', 'already_on_strava', 'pending_review', 'queued'


def classify_activity(
    activity: dict[str, Any],
    commute_rules: dict[str, Any],
    athlete: dict[str, Any],
    auto_upload_non_commutes: bool = False,
) -> ClassificationResult:
    """
    Deterministic classifier separating daily commutes from structured training & Zwift rides.
    Decides default Strava routing state so commutes stay off Strava.
    """
    source = (activity.get("source") or "").upper()
    name = (activity.get("name") or "").strip()
    name_lower = name.lower()
    gear_lower = (activity.get("gear_name") or "").lower()
    trainer = bool(activity.get("trainer"))
    activity_type = (activity.get("activity_type") or "Ride").lower()

    # 0. Strength / Weight Training sessions
    if any(k in activity_type for k in ("weight", "strength", "gym", "workout")) and "ride" not in activity_type:
        return ClassificationResult(
            category="strength",
            confidence=0.98,
            reason="Strength / resistance training session (kept off Strava by default)",
            default_strava_status="not_eligible",
        )

    # 0b. Walk / Hike / Run / Trail / Swim / Ski cross-training -> eligible for Strava review
    if any(k in activity_type for k in ("walk", "hike", "run", "trail", "swim", "ski", "row")) and "ride" not in activity_type:
        already_strava = source == "STRAVA" or bool(activity.get("strava_activity_id"))
        strava_status = "already_on_strava" if already_strava else (
            "queued" if auto_upload_non_commutes else "pending_review"
        )
        return ClassificationResult(
            category="cross_training",
            confidence=0.98,
            reason=f"Outdoor cross-training ({activity.get('activity_type')}) — eligible for Strava",
            default_strava_status=strava_status,
        )

    # 1. Indoor / Zwift rides are never commutes
    if trainer or "zwift" in name_lower or source == "ZWIFT" or "virtual" in activity_type:
        strava_status = "already_on_strava" if source in ("ZWIFT", "STRAVA") else (
            "queued" if auto_upload_non_commutes else "pending_review"
        )
        return ClassificationResult(
            category="zwift",
            confidence=0.99,
            reason="Indoor / Zwift trainer session",
            default_strava_status=strava_status,
        )

    # 2. Check GPS geofences (Home <-> Work)
    home_lat = commute_rules.get("home_lat")
    home_lng = commute_rules.get("home_lng")
    work_lat = commute_rules.get("work_lat")
    work_lng = commute_rules.get("work_lng")
    radius_m = float(commute_rules.get("geofence_radius_m", 450))
    baseline_km = float(athlete.get("commute_one_way_km", 11.5))
    ext_mult = float(commute_rules.get("extended_distance_multiplier", 1.65))

    s_lat = activity.get("start_lat")
    s_lng = activity.get("start_lng")
    e_lat = activity.get("end_lat")
    e_lng = activity.get("end_lng")
    dist_km = float(activity.get("distance_m") or 0) / 1000.0
    intensity_factor = float(activity.get("intensity_factor") or 0)

    if None not in (home_lat, home_lng, work_lat, work_lng, s_lat, s_lng, e_lat, e_lng):
        start_near_home = haversine_m(s_lat, s_lng, home_lat, home_lng) <= radius_m
        start_near_work = haversine_m(s_lat, s_lng, work_lat, work_lng) <= radius_m
        end_near_home = haversine_m(e_lat, e_lng, home_lat, home_lng) <= radius_m
        end_near_work = haversine_m(e_lat, e_lng, work_lat, work_lng) <= radius_m

        is_hw = (start_near_home and end_near_work) or (start_near_work and end_near_home)
        if is_hw:
            direction = "Home → Work" if start_near_home else "Work → Home"
            # Detect scenic detour / training-extended commute
            if baseline_km > 0 and (dist_km >= baseline_km * ext_mult or (dist_km >= baseline_km * 1.35 and intensity_factor >= 0.80)):
                return ClassificationResult(
                    category="commute_extended",
                    confidence=0.86,
                    reason=f"GPS {direction} detour ({dist_km:.1f} km vs {baseline_km:.1f} km baseline) — review before Strava",
                    default_strava_status="pending_review",
                )
            return ClassificationResult(
                category="commute",
                confidence=0.97,
                reason=f"GPS geofence match ({direction}, {dist_km:.1f} km)",
                default_strava_status="not_eligible",
            )

    # 3. Native commute flag or title keywords
    title_keywords = [k.lower() for k in commute_rules.get("title_keywords", []) if k]
    if activity.get("raw_commute_flag") or any(kw in name_lower for kw in title_keywords):
        if baseline_km > 0 and dist_km >= baseline_km * ext_mult:
            return ClassificationResult(
                category="commute_extended",
                confidence=0.80,
                reason=f"Commute keyword/flag with extended distance ({dist_km:.1f} km)",
                default_strava_status="pending_review",
            )
        return ClassificationResult(
            category="commute",
            confidence=0.90,
            reason="Matched commute flag or title keyword",
            default_strava_status="not_eligible",
        )

    # 4. Commuter bike + short weekday ride heuristic
    bike_keywords = [k.lower() for k in commute_rules.get("commuter_bike_keywords", []) if k]
    if gear_lower and any(bk in gear_lower for bk in bike_keywords) and dist_km <= baseline_km * 1.45:
        return ClassificationResult(
            category="commute",
            confidence=0.78,
            reason=f"Commuter bike ({activity.get('gear_name')}) within commute distance",
            default_strava_status="not_eligible",
        )

    # 5. Non-commute outdoor training / recovery ride -> eligible for Strava
    already_strava = source == "STRAVA" or bool(activity.get("strava_activity_id"))
    if already_strava:
        strava_status = "already_on_strava"
    elif auto_upload_non_commutes:
        strava_status = "queued"
    else:
        strava_status = "pending_review"

    if intensity_factor and intensity_factor < 0.62 and (activity.get("moving_time_s") or 0) <= 3600:
        return ClassificationResult(
            category="recovery",
            confidence=0.82,
            reason=f"Outdoor easy recovery spin (IF {intensity_factor:.2f})",
            default_strava_status=strava_status,
        )

    return ClassificationResult(
        category="training",
        confidence=0.90,
        reason="Outdoor non-commute training ride — eligible for Strava",
        default_strava_status=strava_status,
    )
