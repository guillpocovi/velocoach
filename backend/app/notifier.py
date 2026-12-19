from __future__ import annotations

import re
from typing import Any

import httpx

from .db import Database


def strip_markdown_for_push(text: str, max_len: int = 260) -> str:
    """Convert Markdown coaching text into a crisp, readable phone lock-screen notification body."""
    lines = []
    for raw in (text or "").splitlines():
        s = raw.strip()
        if not s or s.startswith("---") or s.startswith("# "):
            continue
        # Drop pure section headings so the body stays dense and informative
        if s.startswith("### ") or s.startswith("## "):
            continue
        s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
        s = re.sub(r"`([^`]+)`", r"\1", s)
        s = re.sub(r"^[-*]\s+", "", s)
        if s:
            lines.append(s)
    joined = " ".join(lines).strip()
    if len(joined) > max_len:
        joined = joined[: max_len - 1].rsplit(" ", 1)[0].rstrip(".,;:") + "…"
    return joined


async def send_ha_push(
    db: Database,
    *,
    kind: str,
    title: str,
    message: str,
    tab: str = "today",
    ref_key: str | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """
    Send a text-only push notification via Home Assistant's mobile_app notify service.
    Zero Garmin/Intervals raw health data is stored in HA—only the short alert text + link back to VeloCoach.
    """
    cfg = db.get_setting("notifications")
    if not force and not cfg.get("enabled"):
        return {"ok": False, "skipped": True, "reason": "Notifications are disabled in Settings."}

    if ref_key and not force and db.has_notification_ref(kind, ref_key):
        return {"ok": True, "skipped": True, "reason": "Already notified for this item."}

    ha_url = (cfg.get("ha_url") or "").strip().rstrip("/")
    ha_token = (cfg.get("ha_token") or "").strip()
    service = (cfg.get("ha_notify_service") or "").strip()
    if service.startswith("notify."):
        service = service.split(".", 1)[1]
    app_url = (cfg.get("app_url") or "http://192.168.1.160:8090").strip().rstrip("/")

    if not ha_url or not ha_token or not service:
        err = "Configure HA URL, Long-Lived Access Token, and mobile notify service in Settings."
        db.log_notification(kind, title, message, ref_key=ref_key, status="failed", error=err)
        raise ValueError(err)

    target_url = f"{app_url}/?tab={tab}"
    payload = {
        "title": title,
        "message": message,
        "data": {
            "url": target_url,
            "clickAction": target_url,
            "group": "velocoach",
            "tag": f"velocoach-{kind}",
            "channel": "VeloCoach",
        },
    }
    endpoint = f"{ha_url}/api/services/notify/{service}"

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {ha_token}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
        entry = db.log_notification(kind, title, message, ref_key=ref_key, status="sent")
        return {"ok": True, "entry": entry}
    except Exception as exc:
        err = str(exc)
        db.log_notification(kind, title, message, ref_key=ref_key, status="failed", error=err)
        raise RuntimeError(f"HA notification failed ({endpoint}): {err}") from exc
