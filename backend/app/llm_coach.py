from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import httpx

from .db import Database
from .workouts import validate_custom_segments, to_intervals_workout_text, expand_segments_for_chart

# Single-flight lock to respect llama-server --parallel 1 on Qwen4-35B-A3B
_LLM_LOCK = asyncio.Lock()

COACH_SYSTEM_PROMPT = """You are VeloCoach, an elite, data-driven cycling coach (blending TrainerRoad periodization, Dr. Stephen Seiler's durability principles, and Garmin readiness science).
The athlete commutes regularly by bike, trains indoors on Zwift, and rides outdoors with Garmin.
CRITICAL RULES:
1. All numbers in the JSON telemetry context are pre-calculated and authoritative. Never invent metrics or contradict the physiological guardrails.
2. Always account for weekday commute TSS and watch for "commute intensity creep" (riding commutes too hard in Zone 3 and sabotaging quality Zwift intervals).
3. Also account for non-cycling daily movement load (`daily_activity`: steps, active calories/minutes, floors) and daytime stress/respiration — big days on your feet (>10k–12k steps) add real leg fatigue even when cycling TSS is low.
4. Be crisp, motivating, practical, and specific—use exact watt ranges, duration, and actionable pacing cues. Avoid generic fluff.
"""


def _split_think_tags(text: str, reasoning_field: str | None) -> tuple[str, str | None]:
    reasoning = reasoning_field.strip() if reasoning_field else None
    cleaned = text or ""
    m = re.search(r"<think>(.*?)</think>", cleaned, flags=re.DOTALL)
    if m:
        extracted = m.group(1).strip()
        if extracted and not reasoning:
            reasoning = extracted
        cleaned = re.sub(r"<think>.*?</think>", "", cleaned, flags=re.DOTALL).strip()
    return cleaned.strip(), reasoning


async def check_llm_health(db: Database) -> dict[str, Any]:
    cfg = db.get_setting("llm")
    base_url = cfg["base_url"].rstrip("/")
    headers = {"Authorization": f"Bearer {cfg['api_key']}"} if cfg.get("api_key") else {}
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.get(f"{base_url}/v1/models", headers=headers)
            resp.raise_for_status()
            payload = resp.json()
        models = []
        for item in payload.get("data", []):
            status = item.get("status") or {}
            meta = item.get("meta") or {}
            models.append(
                {
                    "id": item.get("id"),
                    "state": status.get("value", "ready"),
                    "n_ctx": meta.get("n_ctx") or item.get("context_length"),
                }
            )
        return {"ok": True, "base_url": base_url, "models": models}
    except Exception as exc:
        return {"ok": False, "base_url": base_url, "error": str(exc), "models": []}


async def call_llm(
    db: Database,
    messages: list[dict[str, str]],
    tier: str = "coach",  # 'fast', 'coach', 'think'
    temperature: float | None = None,
    max_tokens: int = 1200,
) -> dict[str, Any]:
    cfg = db.get_setting("llm")
    base_url = cfg["base_url"].rstrip("/")
    model_map = {
        "fast": cfg.get("fast_model", "Qwen3.5-4B-Q4_K_M"),
        "coach": cfg.get("coach_model", "Qwen4-35B-A3B"),
        "think": cfg.get("think_model", "Qwen4-35B-A3B-think"),
    }
    model = model_map.get(tier, cfg.get("coach_model", "Qwen4-35B-A3B"))
    timeout_s = float(cfg.get("timeout_seconds", 120))
    headers = {"Content-Type": "application/json"}
    if cfg.get("api_key"):
        headers["Authorization"] = f"Bearer {cfg['api_key']}"

    body: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
    }
    if temperature is not None:
        body["temperature"] = temperature

    async with _LLM_LOCK:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            resp = await client.post(f"{base_url}/v1/chat/completions", headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()

    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    raw_content = msg.get("content") or ""
    raw_reasoning = msg.get("reasoning_content")
    content, reasoning = _split_think_tags(raw_content, raw_reasoning)
    usage = data.get("usage") or {}
    return {
        "model": model,
        "content": content,
        "reasoning_content": reasoning,
        "usage": usage,
    }


async def get_or_generate_morning_briefing(
    db: Database,
    context: dict[str, Any],
    force: bool = False,
) -> dict[str, Any]:
    latest_ride_date = context["recent_14_rides"][0]["date"] if context["recent_14_rides"] else "none"
    cache_key = f"briefing:{context['today']}:{latest_ride_date}:{context['readiness']['score']}"
    if not force:
        cached = db.get_cache(cache_key)
        if cached:
            return {**cached, "cached": True}

    prompt = (
        "Generate today's concise Morning Coaching Briefing based on this athlete telemetry JSON.\n"
        "Format with clean Markdown using these exact 4 short sections:\n"
        "### Form & Readiness Verdict\n(2 crisp sentences summarizing readiness score, HRV/sleep, CTL/ATL/TSB, and yesterday's step/activity load if notable)\n"
        "### Today's Training Focus\n(Specific recommendation for today's workout with watt targets & why)\n"
        "### Commute Strategy\n(Exact pacing/zone guidance for today's commute given recent commute IF & load)\n"
        "### Coach's Edge\n(1 actionable tip for nutrition, cadence, or recovery today)\n\n"
        f"TELEMETRY JSON:\n{json.dumps(context, indent=2)}"
    )
    res = await call_llm(
        db,
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        tier="coach",
        temperature=0.55,
        max_tokens=750,
    )
    saved = db.set_cache(
        cache_key,
        kind="morning_briefing",
        model=res["model"],
        content=res["content"],
        reasoning_content=res["reasoning_content"],
        metadata={"usage": res["usage"]},
    )
    return {**saved, "cached": False}


async def get_or_generate_evening_briefing(
    db: Database,
    context: dict[str, Any],
    force: bool = False,
) -> dict[str, Any]:
    """Evening recap of today's rides + tomorrow's workout & commute preparation."""
    today = context["today"]
    today_rides = [r for r in context["recent_14_rides"] if r["date"] == today]
    cache_key = f"evening_briefing:{today}:{len(today_rides)}:{sum(r['tss'] for r in today_rides)}"
    if not force:
        cached = db.get_cache(cache_key)
        if cached:
            return {**cached, "cached": True}

    tomorrow_plan = (
        context["upcoming_7d_plan"][1]
        if len(context.get("upcoming_7d_plan") or []) > 1
        else None
    )
    prompt = (
        "Generate tonight's concise Evening Coaching Recap & Tomorrow Prep Briefing based on this athlete telemetry JSON.\n"
        "Format with clean Markdown using these exact 4 short sections:\n"
        "### Today's Recap\n(2 sentences summarizing what was ridden today—commutes, Zwift/outdoor, TSS—plus today's step count/active load and how it shifted fatigue/TSB)\n"
        "### Recovery & Sleep Tonight\n(Specific hydration, carbs/protein, or bedtime target to absorb today's load)\n"
        "### Tomorrow's Focus\n(Preview tomorrow's planned workout/strength/rest from upcoming_7d_plan with key watt targets)\n"
        "### Tomorrow's Commute Prep\n(Whether to prep the commuter bike for easy Z1/Z2 or consider skipping the bike commute to stay fresh)\n\n"
        f"TODAY'S RIDES:\n{json.dumps(today_rides, indent=2)}\n\n"
        f"TOMORROW'S PLAN:\n{json.dumps(tomorrow_plan, indent=2)}\n\n"
        f"TELEMETRY JSON:\n{json.dumps(context, indent=2)}"
    )
    res = await call_llm(
        db,
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        tier="coach",
        temperature=0.55,
        max_tokens=750,
    )
    saved = db.set_cache(
        cache_key,
        kind="evening_briefing",
        model=res["model"],
        content=res["content"],
        reasoning_content=res["reasoning_content"],
        metadata={"usage": res["usage"]},
    )
    return {**saved, "cached": False}


async def get_or_generate_weekly_plan(
    db: Database,
    context: dict[str, Any],
    force: bool = False,
) -> dict[str, Any]:
    cache_key = f"weekly_plan:{context['today']}:{context['current_form'].get('ctl_fitness')}"
    if not force:
        cached = db.get_cache(cache_key)
        if cached:
            return {**cached, "cached": True}

    prompt = (
        "As an elite cycling coach, design this athlete's **Next 7-Day Focus & Adaptive Training Block**.\n"
        "Explicitly balance their weekday bike commutes with 2–3 high-value indoor Zwift sessions and weekend riding to lift FTP without overreaching.\n"
        "Return clean Markdown with:\n"
        "1. **Block Theme & Why Now** (referencing current Progression Levels, CTL/TSB, and commute share)\n"
        "2. **7-Day Day-by-Day Schedule** (Markdown table: Day | Commute Guidance | Key Session | Target Zone & TSS)\n"
        "3. **Key Progression Target** (which 1–2 Progression Levels we're pushing up this week and what triggers an audible/swap)\n\n"
        f"TELEMETRY JSON:\n{json.dumps(context, indent=2)}"
    )
    res = await call_llm(
        db,
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        tier="think",
        temperature=0.6,
        max_tokens=2200,
    )
    saved = db.set_cache(
        cache_key,
        kind="weekly_plan",
        model=res["model"],
        content=res["content"],
        reasoning_content=res["reasoning_content"],
        metadata={"usage": res["usage"]},
    )
    return {**saved, "cached": False}


async def generate_activity_debrief(
    db: Database,
    activity: dict[str, Any],
    context: dict[str, Any],
    force: bool = False,
) -> dict[str, Any]:
    if not force and activity.get("ai_debrief"):
        return {**activity["ai_debrief"], "cached": True}

    ride_snapshot = {
        "name": activity["name"],
        "date": activity["start_date_local"],
        "category": activity["category"],
        "classification_reason": activity["classification_reason"],
        "duration_min": round((activity.get("moving_time_s") or 0) / 60, 1),
        "distance_km": round((activity.get("distance_m") or 0) / 1000, 1),
        "elevation_m": round(activity.get("elevation_m") or 0),
        "avg_watts": activity.get("avg_watts"),
        "normalized_watts": activity.get("normalized_watts"),
        "avg_hr": activity.get("avg_hr"),
        "max_hr": activity.get("max_hr"),
        "tss": activity.get("tss"),
        "intensity_factor": activity.get("intensity_factor"),
        "efficiency_factor": activity.get("efficiency_factor"),
        "decoupling_pct": activity.get("decoupling"),
        "variability_index": activity.get("variability_index"),
        "power_zones_sec": activity.get("power_zones"),
    }

    prompt = (
        "Provide a sharp, coach-grade Post-Ride Analysis (max 180 words) for this specific ride in the context of the athlete's current form.\n"
        "Cover: (1) Execution & Pacing (VI, IF, watts vs FTP), (2) Aerobic Efficiency / Cardiac Drift (EF & decoupling), "
        "(3) Commute/Training impact & next-ride takeaway.\n\n"
        f"RIDE:\n{json.dumps(ride_snapshot, indent=2)}\n\n"
        f"ATHLETE CONTEXT:\n{json.dumps({'athlete': context['athlete'], 'current_form': context['current_form'], 'readiness': context['readiness'], 'commute_load': context['commute_load']}, indent=2)}"
    )
    # Use fast 4B for routine commutes unless extended; 35B MoE for training/Zwift/extended rides
    tier = "fast" if activity["category"] == "commute" else "coach"
    res = await call_llm(
        db,
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        tier=tier,
        temperature=0.5,
        max_tokens=500,
    )
    debrief = {
        "model": res["model"],
        "content": res["content"],
        "reasoning_content": res["reasoning_content"],
    }
    with db.connect() as conn:
        conn.execute(
            "UPDATE activities SET ai_debrief_json = ? WHERE id = ?",
            (json.dumps(debrief), activity["id"]),
        )
    return {**debrief, "cached": False}


async def chat_with_coach(
    db: Database,
    user_message: str,
    context: dict[str, Any],
    deep_think: bool = False,
) -> dict[str, Any]:
    history = db.list_chat_messages(limit=12)
    db.add_chat_message("user", user_message)

    messages: list[dict[str, str]] = [
        {
            "role": "system",
            "content": (
                f"{COACH_SYSTEM_PROMPT}\n\n"
                f"LIVE ATHLETE TELEMETRY SNAPSHOT:\n{json.dumps(context)}"
            ),
        }
    ]
    for h in history:
        messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": user_message})

    tier = "think" if deep_think else "coach"
    res = await call_llm(
        db,
        messages,
        tier=tier,
        temperature=0.6,
        max_tokens=1600 if deep_think else 900,
    )
    saved = db.add_chat_message(
        "assistant",
        res["content"],
        model=res["model"],
        reasoning_content=res["reasoning_content"],
    )
    return saved


async def generate_ai_workout(
    db: Database,
    request_text: str,
    context: dict[str, Any],
) -> dict[str, Any]:
    """Ask Qwen4-35B-A3B to design a structured workout as JSON, then validate with deterministic safety guardrails."""
    ftp = float(context["athlete"]["ftp_w"] or 250)
    prompt = (
        "Design a safe, realistic structured indoor Zwift/Garmin cycling workout tailored to the athlete's request and current readiness.\n"
        "Respond ONLY with valid JSON (no markdown fences) matching this exact schema:\n"
        "{\n"
        '  "title": "Short workout title",\n'
        '  "zone_focus": "recovery|endurance|tempo|sweet_spot|threshold|vo2max|anaerobic",\n'
        '  "description": "1-2 sentence coaching intent",\n'
        '  "segments": [\n'
        '    {"label": "Warmup", "minutes": 10, "pct_ftp": 52, "pct_ftp_end": 78},\n'
        '    {"label": "Main Set", "minutes": 12, "pct_ftp": 89, "repeats": 3, "off_minutes": 4, "off_pct_ftp": 55},\n'
        '    {"label": "Cooldown", "minutes": 8, "pct_ftp": 58, "pct_ftp_end": 45}\n'
        "  ]\n"
        "}\n\n"
        f"ATHLETE REQUEST: {request_text}\n"
        f"ATHLETE STATE: {json.dumps({'ftp_w': ftp, 'readiness': context['readiness'], 'progression': context['progression_levels_1_to_10'], 'commute_load': context['commute_load']})}"
    )
    res = await call_llm(
        db,
        [
            {"role": "system", "content": "You are an expert cycling physiologist. Output strict valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        tier="coach",
        temperature=0.4,
        max_tokens=700,
    )
    raw = res["content"].strip()
    # Extract JSON block if wrapped
    m = re.search(r"\{.*\}", raw, flags=re.DOTALL)
    if not m:
        raise ValueError("AI Coach did not return valid JSON workout structure.")
    parsed = json.loads(m.group(0))
    cleaned_segs, duration_min, if_val, tss = validate_custom_segments(parsed.get("segments", []))
    title = str(parsed.get("title") or "AI Custom Session")[:72]
    zone_focus = str(parsed.get("zone_focus") or "sweet_spot")
    if zone_focus not in ("recovery", "endurance", "tempo", "sweet_spot", "threshold", "vo2max", "anaerobic"):
        zone_focus = "sweet_spot"
    description = str(parsed.get("description") or "")[:320]

    return {
        "title": title,
        "zone_focus": zone_focus,
        "description": description,
        "duration_min": duration_min,
        "target_tss": tss,
        "intensity_factor": if_val,
        "segments": cleaned_segs,
        "chart_steps": expand_segments_for_chart(cleaned_segs, ftp),
        "intervals_text": to_intervals_workout_text(title, description, cleaned_segs),
        "model": res["model"],
    }


async def generate_ftp_analysis(
    db: Database,
    ftp_intel: dict[str, Any],
    context: dict[str, Any],
    force: bool = False,
) -> dict[str, Any]:
    """TrainerRoad-style AI FTP Detection explanation from local Qwen4-35B-A3B."""
    cache_key = f"ftp_analysis:{context['today']}:{ftp_intel['set_ftp']}:{ftp_intel['detected_ftp']}:{ftp_intel['forecast_28d']}"
    if not force:
        cached = db.get_cache(cache_key)
        if cached:
            return {**cached, "cached": True}

    prompt = (
        "Act as a TrainerRoad-level cycling physiologist explaining this athlete's AI FTP Detection & 8-Week Forecast.\n"
        "Respond in concise Markdown (max 200 words) with 3 short bullet sections:\n"
        "- **Why Your Detected eFTP Is Here:** Explain Set FTP vs Detected eFTP, rolling CP/W', and recent CTL/volume.\n"
        "- **Should You Accept It Today?** Give a clear recommendation (and explain how workout zones will feel).\n"
        "- **Fastest Path to Your 28-Day & 8-Week Target:** Specific coaching advice tying together commutes, Zwift, outdoor rides, and strength.\n\n"
        f"FTP DATA:\n{json.dumps({k: v for k, v in ftp_intel.items() if k != 'chart_series'}, indent=2)}\n\n"
        f"ATHLETE CONTEXT:\n{json.dumps({'athlete': context['athlete'], 'current_form': context['current_form'], 'progression': context['progression_levels_1_to_10'], 'commute_load': context['commute_load']}, indent=2)}"
    )
    res = await call_llm(
        db,
        [
            {"role": "system", "content": COACH_SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        tier="coach",
        temperature=0.5,
        max_tokens=550,
    )
    saved = db.set_cache(
        cache_key,
        kind="ftp_analysis",
        model=res["model"],
        content=res["content"],
        reasoning_content=res["reasoning_content"],
    )
    return {**saved, "cached": False}
