from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from xml.sax.saxutils import escape


@dataclass
class WorkoutTemplate:
    id: str
    title: str
    zone_focus: str  # recovery, endurance, tempo, sweet_spot, threshold, vo2max, anaerobic, strength
    level: float     # TrainerRoad-style difficulty 1.0 - 9.0
    duration_min: int
    target_tss: int
    intensity_factor: float
    description: str
    segments: list[dict[str, Any]]  # [{label, minutes, pct_ftp, pct_ftp_end?, repeats?, off_minutes?, off_pct_ftp?}]
    environment: str = "indoor"     # 'indoor' | 'outdoor' | 'strength'
    exercises: list[dict[str, str]] | None = None  # For strength templates: [{name, sets, reps, cue}]


WORKOUT_LIBRARY: list[WorkoutTemplate] = [
    WorkoutTemplate(
        id="lib-recovery-spin",
        title="Easy Flush Spin 40",
        zone_focus="recovery",
        level=2.0,
        duration_min=40,
        target_tss=22,
        intensity_factor=0.55,
        description="High-cadence (90+ rpm) active recovery spin to flush legs after heavy commute + interval load.",
        segments=[
            {"label": "Warmup", "minutes": 5, "pct_ftp": 48, "pct_ftp_end": 55},
            {"label": "Easy Spin", "minutes": 30, "pct_ftp": 56},
            {"label": "Cooldown", "minutes": 5, "pct_ftp": 55, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-endurance-60",
        title="Aerobic Cruise Z2 60",
        zone_focus="endurance",
        level=3.5,
        duration_min=60,
        target_tss=46,
        intensity_factor=0.68,
        description="Steady Zone 2 mitochondrial builder—pair easily with weekday commuting without adding deep fatigue.",
        segments=[
            {"label": "Warmup", "minutes": 8, "pct_ftp": 52, "pct_ftp_end": 66},
            {"label": "Steady Z2", "minutes": 44, "pct_ftp": 69},
            {"label": "Cooldown", "minutes": 8, "pct_ftp": 64, "pct_ftp_end": 48},
        ],
    ),
    WorkoutTemplate(
        id="lib-endurance-90",
        title="Durability Endurance 90",
        zone_focus="endurance",
        level=5.2,
        duration_min=90,
        target_tss=72,
        intensity_factor=0.70,
        description="Extended aerobic durability ride with three gentle cadence pickups to sharpen pedaling efficiency.",
        segments=[
            {"label": "Warmup", "minutes": 10, "pct_ftp": 52, "pct_ftp_end": 68},
            {"label": "Endurance Block 1", "minutes": 35, "pct_ftp": 70},
            {"label": "Tempo Nudge", "minutes": 8, "pct_ftp": 78},
            {"label": "Endurance Block 2", "minutes": 27, "pct_ftp": 68},
            {"label": "Cooldown", "minutes": 10, "pct_ftp": 62, "pct_ftp_end": 48},
        ],
    ),
    WorkoutTemplate(
        id="lib-tempo-3x15",
        title="Aerobic Tempo 3×15",
        zone_focus="tempo",
        level=4.4,
        duration_min=65,
        target_tss=64,
        intensity_factor=0.78,
        description="Three 15-minute muscular endurance blocks at 82% FTP—builds stamina for brisk commutes and long climbs.",
        segments=[
            {"label": "Warmup", "minutes": 10, "pct_ftp": 52, "pct_ftp_end": 74},
            {"label": "Tempo", "minutes": 15, "pct_ftp": 82, "repeats": 3, "off_minutes": 4, "off_pct_ftp": 55},
            {"label": "Cooldown", "minutes": 2, "pct_ftp": 55, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-ss-3x12",
        title="Sweet Spot Base 3×12",
        zone_focus="sweet_spot",
        level=4.0,
        duration_min=60,
        target_tss=68,
        intensity_factor=0.83,
        description="Classic TrainerRoad-style Sweet Spot progression: 36 minutes at 89% FTP for high FTP gain per hour.",
        segments=[
            {"label": "Warmup", "minutes": 10, "pct_ftp": 50, "pct_ftp_end": 78},
            {"label": "Sweet Spot", "minutes": 12, "pct_ftp": 89, "repeats": 3, "off_minutes": 4, "off_pct_ftp": 55},
            {"label": "Cooldown", "minutes": 6, "pct_ftp": 58, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-ss-3x15",
        title="Sweet Spot Builder 3×15",
        zone_focus="sweet_spot",
        level=5.4,
        duration_min=70,
        target_tss=82,
        intensity_factor=0.85,
        description="45 minutes of high-value Sweet Spot (90% FTP)—ideal mid-week Zwift anchor session.",
        segments=[
            {"label": "Warmup", "minutes": 10, "pct_ftp": 52, "pct_ftp_end": 80},
            {"label": "Sweet Spot", "minutes": 15, "pct_ftp": 90, "repeats": 3, "off_minutes": 4, "off_pct_ftp": 55},
            {"label": "Cooldown", "minutes": 7, "pct_ftp": 56, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-over-unders-3x12",
        title="Lactate Clearance Over-Unders 3×12",
        zone_focus="threshold",
        level=5.6,
        duration_min=65,
        target_tss=78,
        intensity_factor=0.86,
        description="Alternating 2 min at 92% / 2 min at 105% FTP teaches your muscles to clear lactate under load.",
        segments=[
            {"label": "Warmup", "minutes": 10, "pct_ftp": 52, "pct_ftp_end": 82},
            {"label": "Under/Over Set 1", "minutes": 2, "pct_ftp": 105, "repeats": 3, "off_minutes": 2, "off_pct_ftp": 92},
            {"label": "Recovery", "minutes": 5, "pct_ftp": 52},
            {"label": "Under/Over Set 2", "minutes": 2, "pct_ftp": 105, "repeats": 3, "off_minutes": 2, "off_pct_ftp": 92},
            {"label": "Recovery", "minutes": 5, "pct_ftp": 52},
            {"label": "Under/Over Set 3", "minutes": 2, "pct_ftp": 105, "repeats": 3, "off_minutes": 2, "off_pct_ftp": 92},
            {"label": "Cooldown", "minutes": 9, "pct_ftp": 58, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-threshold-3x10",
        title="Threshold Cruise 3×10",
        zone_focus="threshold",
        level=5.0,
        duration_min=60,
        target_tss=74,
        intensity_factor=0.86,
        description="30 minutes right at 98–100% FTP to extend time-to-exhaustion at threshold.",
        segments=[
            {"label": "Warmup", "minutes": 12, "pct_ftp": 50, "pct_ftp_end": 82},
            {"label": "Threshold", "minutes": 10, "pct_ftp": 99, "repeats": 3, "off_minutes": 5, "off_pct_ftp": 54},
            {"label": "Cooldown", "minutes": 8, "pct_ftp": 56, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-vo2-5x4",
        title="VO2max Classic 5×4",
        zone_focus="vo2max",
        level=5.8,
        duration_min=60,
        target_tss=79,
        intensity_factor=0.89,
        description="Five 4-minute intervals at 112% FTP with 4-minute recoveries—potent aerobic ceiling booster.",
        segments=[
            {"label": "Warmup", "minutes": 12, "pct_ftp": 52, "pct_ftp_end": 84},
            {"label": "VO2max", "minutes": 4, "pct_ftp": 112, "repeats": 5, "off_minutes": 4, "off_pct_ftp": 52},
            {"label": "Cooldown", "minutes": 8, "pct_ftp": 56, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-vo2-30-30",
        title="Micro-Burst VO2 3×(8×30/30s)",
        zone_focus="vo2max",
        level=4.9,
        duration_min=55,
        target_tss=69,
        intensity_factor=0.87,
        description="High-uptake 30s @ 120% / 30s @ 55% micro-intervals—mentally engaging on Zwift with high time near VO2max.",
        segments=[
            {"label": "Warmup", "minutes": 11, "pct_ftp": 52, "pct_ftp_end": 82},
            {"label": "30/30 Set 1", "minutes": 0.5, "pct_ftp": 120, "repeats": 8, "off_minutes": 0.5, "off_pct_ftp": 55},
            {"label": "Rest", "minutes": 5, "pct_ftp": 50},
            {"label": "30/30 Set 2", "minutes": 0.5, "pct_ftp": 120, "repeats": 8, "off_minutes": 0.5, "off_pct_ftp": 55},
            {"label": "Rest", "minutes": 5, "pct_ftp": 50},
            {"label": "30/30 Set 3", "minutes": 0.5, "pct_ftp": 120, "repeats": 8, "off_minutes": 0.5, "off_pct_ftp": 55},
            {"label": "Cooldown", "minutes": 10, "pct_ftp": 55, "pct_ftp_end": 45},
        ],
    ),
    WorkoutTemplate(
        id="lib-anaerobic-8x1",
        title="Anaerobic Punch 8×1m",
        zone_focus="anaerobic",
        level=5.2,
        duration_min=55,
        target_tss=66,
        intensity_factor=0.85,
        description="Eight 1-minute surges at 128% FTP with generous recovery—sharpens punchy climbs and group surges.",
        segments=[
            {"label": "Warmup", "minutes": 12, "pct_ftp": 52, "pct_ftp_end": 80},
            {"label": "Anaerobic Surge", "minutes": 1, "pct_ftp": 128, "repeats": 8, "off_minutes": 3.5, "off_pct_ftp": 52},
            {"label": "Cooldown", "minutes": 7, "pct_ftp": 55, "pct_ftp_end": 45},
        ],
    ),
    # ---------- Outdoor Road / Gravel Workouts (Garmin Edge Ready) ----------
    WorkoutTemplate(
        id="lib-outdoor-endurance-120",
        title="Outdoor Aerobic Base & Cadence 2h",
        zone_focus="endurance",
        level=5.5,
        duration_min=120,
        target_tss=98,
        intensity_factor=0.70,
        environment="outdoor",
        description="Steady outdoor Zone 2 endurance ride—keep climbs capped at 80% FTP and stay smooth in the wind to build deep durability.",
        segments=[
            {"label": "Roll Out Warmup", "minutes": 15, "pct_ftp": 55, "pct_ftp_end": 68},
            {"label": "Steady Z2 Cruise", "minutes": 90, "pct_ftp": 70},
            {"label": "Easy Spin Home", "minutes": 15, "pct_ftp": 62, "pct_ftp_end": 50},
        ],
    ),
    WorkoutTemplate(
        id="lib-outdoor-tempo-climbs-105",
        title="Outdoor Rolling Tempo & Sweet Spot 1h45",
        zone_focus="sweet_spot",
        level=6.0,
        duration_min=105,
        target_tss=104,
        intensity_factor=0.77,
        environment="outdoor",
        description="Three open-road 15-minute Sweet Spot / Tempo blocks on rolling terrain surrounded by relaxed Z2 cruising.",
        segments=[
            {"label": "Warmup", "minutes": 18, "pct_ftp": 55, "pct_ftp_end": 72},
            {"label": "Road Sweet Spot", "minutes": 15, "pct_ftp": 88, "repeats": 3, "off_minutes": 8, "off_pct_ftp": 65},
            {"label": "Z2 Cruise Home", "minutes": 18, "pct_ftp": 64, "pct_ftp_end": 52},
        ],
    ),
    WorkoutTemplate(
        id="lib-outdoor-threshold-90",
        title="Outdoor Threshold Road Effort 1h30",
        zone_focus="threshold",
        level=6.2,
        duration_min=90,
        target_tss=96,
        intensity_factor=0.80,
        environment="outdoor",
        description="Two sustained 16-minute road threshold blocks (96% FTP) on uninterrupted stretches, framed by Z2 endurance.",
        segments=[
            {"label": "Warmup", "minutes": 20, "pct_ftp": 55, "pct_ftp_end": 75},
            {"label": "Road Threshold", "minutes": 16, "pct_ftp": 96, "repeats": 2, "off_minutes": 10, "off_pct_ftp": 62},
            {"label": "Easy Spin Home", "minutes": 18, "pct_ftp": 60, "pct_ftp_end": 48},
        ],
    ),
    # ---------- Cycling-Specific Strength Training ----------
    WorkoutTemplate(
        id="lib-strength-lower-power",
        title="Cyclist Lower-Body Force & Torque",
        zone_focus="strength",
        level=5.0,
        duration_min=40,
        target_tss=28,
        intensity_factor=0.60,
        environment="strength",
        description="Heavy, low-rep single-leg & posterior-chain force work to boost pedaling torque and sprint/climbing economy—best paired on hard-day evenings or >36h before VO2max.",
        segments=[
            {"label": "Dynamic Mobility", "minutes": 8, "pct_ftp": 45},
            {"label": "Compound Strength", "minutes": 24, "pct_ftp": 75},
            {"label": "Core & Cool-Down", "minutes": 8, "pct_ftp": 45},
        ],
        exercises=[
            {"name": "Bulgarian Split Squats", "sets": "3", "reps": "6–8 / leg", "cue": "Controlled 2s lower, explosive drive up (RPE 7–8)"},
            {"name": "Romanian Deadlift (RDL)", "sets": "3", "reps": "8", "cue": "Hinge at hips, load glutes & hamstrings, neutral spine"},
            {"name": "Trap-Bar / Goblet Squat", "sets": "3", "reps": "6", "cue": "Full depth, drive knees out, 2 min rest between sets"},
            {"name": "Single-Leg Calf Raise", "sets": "3", "reps": "12 / leg", "cue": "Full ankle stiffness for power transfer to the pedal"},
            {"name": "Dead Bug + Hollow Hold", "sets": "3", "reps": "10 / side", "cue": "Lock lower back flat—anti-extension bike posture"},
        ],
    ),
    WorkoutTemplate(
        id="lib-strength-core-stability",
        title="Cyclist Core, Glutes & Mobility 25",
        zone_focus="strength",
        level=3.2,
        duration_min=25,
        target_tss=14,
        intensity_factor=0.50,
        environment="strength",
        description="Low-fatigue core stability, glute activation, and hip-flexor mobility—safe even on moderate readiness days without leaving heavy legs for tomorrow's Zwift.",
        segments=[
            {"label": "Hip & Thoracic Mobility", "minutes": 7, "pct_ftp": 42},
            {"label": "Glute & Core Circuit", "minutes": 14, "pct_ftp": 58},
            {"label": "Stretch & Decompress", "minutes": 4, "pct_ftp": 40},
        ],
        exercises=[
            {"name": "Single-Leg Glute Bridge", "sets": "3", "reps": "12 / leg", "cue": "Pause 2s at top, fire glutes without hamstring cramp"},
            {"name": "Side Plank with Hip Dip", "sets": "3", "reps": "35s / side", "cue": "Lateral pelvic stability under out-of-saddle torque"},
            {"name": "Pallof Press (Band/Cable)", "sets": "3", "reps": "10 / side", "cue": "Anti-rotation core stability for aero/TT position"},
            {"name": "Bird-Dog Hold", "sets": "3", "reps": "8 / side", "cue": "Slow reach, zero lumbar sway"},
            {"name": "Couch Stretch & World's Greatest", "sets": "2", "reps": "45s / side", "cue": "Undo tight hip flexors from desk + commuting"},
        ],
    ),
    WorkoutTemplate(
        id="lib-strength-maintenance",
        title="In-Season Strength Maintenance 30",
        zone_focus="strength",
        level=4.2,
        duration_min=30,
        target_tss=20,
        intensity_factor=0.55,
        environment="strength",
        description="Crisp 2-set maintenance session (moderate load, zero failure) to preserve maximal strength during peak FTP build blocks with minimal soreness.",
        segments=[
            {"label": "Mobility Warmup", "minutes": 6, "pct_ftp": 45},
            {"label": "Maintenance Lifts", "minutes": 18, "pct_ftp": 68},
            {"label": "Core Finisher", "minutes": 6, "pct_ftp": 48},
        ],
        exercises=[
            {"name": "Box Step-Up (Weighted)", "sets": "2", "reps": "8 / leg", "cue": "Cycling-specific knee angle, drive through midfoot"},
            {"name": "Kettlebell Swing", "sets": "3", "reps": "12", "cue": "Crisp hip snap, stop well short of fatigue"},
            {"name": "Push-Up + Renegade Row", "sets": "2", "reps": "10", "cue": "Upper-body & handlebar stability"},
            {"name": "Copenhagen Plank (Short Lever)", "sets": "2", "reps": "25s / side", "cue": "Adductor & hip durability"},
        ],
    ),
]


def expand_segments_for_chart(segments: list[dict[str, Any]], ftp: float) -> list[dict[str, Any]]:
    """Expand repeated interval blocks into sequential steps for frontend SVG/Recharts rendering."""
    steps: list[dict[str, Any]] = []
    t = 0.0
    for seg in segments:
        reps = int(seg.get("repeats", 1) or 1)
        dur = float(seg["minutes"])
        p1 = float(seg["pct_ftp"])
        p2 = float(seg.get("pct_ftp_end", p1))
        off_dur = float(seg.get("off_minutes", 0) or 0)
        off_pct = float(seg.get("off_pct_ftp", 52) or 52)
        for r in range(reps):
            steps.append(
                {
                    "label": f"{seg['label']} #{r + 1}" if reps > 1 else seg["label"],
                    "start_min": round(t, 2),
                    "duration_min": round(dur, 2),
                    "pct_ftp": round(p1, 1),
                    "pct_ftp_end": round(p2, 1),
                    "watts": round(ftp * p1 / 100.0),
                    "zone": pct_to_zone(max(p1, p2)),
                }
            )
            t += dur
            if off_dur > 0 and (r < reps - 1 or reps > 1):
                steps.append(
                    {
                        "label": "Recovery",
                        "start_min": round(t, 2),
                        "duration_min": round(off_dur, 2),
                        "pct_ftp": round(off_pct, 1),
                        "pct_ftp_end": round(off_pct, 1),
                        "watts": round(ftp * off_pct / 100.0),
                        "zone": pct_to_zone(off_pct),
                    }
                )
                t += off_dur
    return steps


def pct_to_zone(pct_ftp: float) -> str:
    if pct_ftp < 56:
        return "z1"
    if pct_ftp <= 75:
        return "z2"
    if pct_ftp <= 87:
        return "z3"
    if pct_ftp <= 94:
        return "ss"
    if pct_ftp <= 105:
        return "z4"
    if pct_ftp <= 120:
        return "z5"
    return "z6"


def _fmt_dur(minutes: float) -> str:
    secs = int(round(minutes * 60))
    if secs % 60 == 0:
        return f"{secs // 60}m"
    if secs < 60:
        return f"{secs}s"
    return f"{secs // 60}m{secs % 60}s"


def to_intervals_workout_text(title: str, description: str, segments: list[dict[str, Any]]) -> str:
    """
    Format structured segments into Intervals.icu workout builder syntax,
    which Intervals.icu automatically syncs to Garmin Connect and Zwift.
    """
    lines = [f"# {title}", description, ""]
    for seg in segments:
        reps = int(seg.get("repeats", 1) or 1)
        dur = float(seg["minutes"])
        p1 = int(round(float(seg["pct_ftp"])))
        p2 = seg.get("pct_ftp_end")
        off_dur = float(seg.get("off_minutes", 0) or 0)
        off_pct = int(round(float(seg.get("off_pct_ftp", 52) or 52)))

        if reps > 1 and off_dur > 0:
            lines.append(f"{seg['label']} {reps}x")
            lines.append(f"- {_fmt_dur(dur)} {p1}%")
            lines.append(f"- {_fmt_dur(off_dur)} {off_pct}%")
            lines.append("")
        elif p2 is not None and int(round(float(p2))) != p1:
            lines.append(f"- {seg['label']} {_fmt_dur(dur)} ramp {p1}%-{int(round(float(p2)))}%")
        else:
            lines.append(f"- {seg['label']} {_fmt_dur(dur)} {p1}%")
    return "\n".join(lines).strip()


def to_zwo_xml(title: str, description: str, segments: list[dict[str, Any]]) -> str:
    """Export a validated Zwift .zwo XML file."""
    xml_parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        "<workout_file>",
        "  <author>VeloCoach AI</author>",
        f"  <name>{escape(title)}</name>",
        f"  <description>{escape(description)}</description>",
        "  <sportType>bike</sportType>",
        "  <workout>",
    ]
    for seg in segments:
        reps = int(seg.get("repeats", 1) or 1)
        dur_s = int(round(float(seg["minutes"]) * 60))
        p1 = round(float(seg["pct_ftp"]) / 100.0, 3)
        p2 = round(float(seg.get("pct_ftp_end", seg["pct_ftp"])) / 100.0, 3)
        off_s = int(round(float(seg.get("off_minutes", 0) or 0) * 60))
        off_p = round(float(seg.get("off_pct_ftp", 52) or 52) / 100.0, 3)

        if reps > 1 and off_s > 0:
            xml_parts.append(
                f'    <IntervalsT Repeat="{reps}" OnDuration="{dur_s}" OffDuration="{off_s}" OnPower="{p1}" OffPower="{off_p}"/>'
            )
        elif p2 > p1:
            xml_parts.append(f'    <Warmup Duration="{dur_s}" PowerLow="{p1}" PowerHigh="{p2}"/>')
        elif p2 < p1:
            xml_parts.append(f'    <Cooldown Duration="{dur_s}" PowerLow="{p1}" PowerHigh="{p2}"/>')
        else:
            xml_parts.append(f'    <SteadyState Duration="{dur_s}" Power="{p1}"/>')

    xml_parts.extend(["  </workout>", "</workout_file>"])
    return "\n".join(xml_parts)


def validate_custom_segments(segments: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int, float, float]:
    """
    Safety guardrail validator for AI-generated or user-edited workouts.
    Caps power/duration to physiologically safe ranges and computes duration, IF, and TSS.
    """
    if not segments:
        raise ValueError("Workout must contain at least one segment.")
    cleaned: list[dict[str, Any]] = []
    total_sec = 0.0
    weighted_p4 = 0.0

    for seg in segments[:20]:
        dur = max(0.25, min(120.0, float(seg.get("minutes", 5))))
        p1 = max(35.0, min(160.0, float(seg.get("pct_ftp", 65))))
        p2 = max(35.0, min(160.0, float(seg.get("pct_ftp_end", p1))))
        reps = max(1, min(20, int(seg.get("repeats", 1) or 1)))
        off_dur = max(0.0, min(30.0, float(seg.get("off_minutes", 0) or 0)))
        off_p = max(35.0, min(105.0, float(seg.get("off_pct_ftp", 52) or 52)))

        # Hard physiological guardrail: prevent impossible intervals (e.g. >115% FTP for >10m)
        if p1 > 115 and dur > 8:
            dur = 6.0
        if p1 > 130 and dur > 3:
            dur = 2.0

        item: dict[str, Any] = {
            "label": str(seg.get("label", "Block"))[:48],
            "minutes": round(dur, 2),
            "pct_ftp": round(p1, 1),
        }
        if abs(p2 - p1) >= 1.0:
            item["pct_ftp_end"] = round(p2, 1)
        if reps > 1:
            item["repeats"] = reps
        if off_dur > 0:
            item["off_minutes"] = round(off_dur, 2)
            item["off_pct_ftp"] = round(off_p, 1)
        cleaned.append(item)

        avg_p = ((p1 + p2) / 2.0) / 100.0
        for _ in range(reps):
            s = dur * 60.0
            total_sec += s
            weighted_p4 += s * (avg_p ** 4)
            if off_dur > 0 and reps > 1:
                os_ = off_dur * 60.0
                total_sec += os_
                weighted_p4 += os_ * ((off_p / 100.0) ** 4)

    duration_min = max(1, int(round(total_sec / 60.0)))
    if_val = (weighted_p4 / max(total_sec, 1.0)) ** 0.25
    tss = (total_sec / 3600.0) * (if_val ** 2) * 100.0
    return cleaned, duration_min, round(if_val, 2), round(tss, 1)


def pick_recommended_workout(
    zone_focus: str,
    progression: list[dict[str, Any]],
    ftp: float,
    environment: str = "indoor",
) -> dict[str, Any]:
    """Select the best matching workout from the library based on zone focus, environment, & progression level."""
    level_by_zone = {p["zone"]: p["level"] for p in progression}
    target_lvl = level_by_zone.get(zone_focus, 4.0) + 0.4
    candidates = [w for w in WORKOUT_LIBRARY if w.environment == environment and w.zone_focus == zone_focus]
    if not candidates:
        candidates = [w for w in WORKOUT_LIBRARY if w.environment == environment]
    if not candidates:
        candidates = [w for w in WORKOUT_LIBRARY if w.zone_focus == zone_focus] or [WORKOUT_LIBRARY[1]]
    best = min(candidates, key=lambda w: abs(w.level - target_lvl))
    return serialize_template(best, ftp)


def serialize_template(t: WorkoutTemplate, ftp: float) -> dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "zone_focus": t.zone_focus,
        "environment": t.environment,
        "level": t.level,
        "duration_min": t.duration_min,
        "target_tss": t.target_tss,
        "intensity_factor": t.intensity_factor,
        "description": t.description,
        "segments": t.segments,
        "exercises": t.exercises or [],
        "chart_steps": expand_segments_for_chart(t.segments, ftp),
        "intervals_text": to_intervals_workout_text(t.title, t.description, t.segments),
    }
