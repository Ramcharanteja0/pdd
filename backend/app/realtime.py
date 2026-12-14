"""Socket.IO realtime server + live crowd simulation.

Protocol-compatible with the frontend's `socket.io-client` v4 (see
`src/hooks/useSocket.js`). All event names and payload shapes match the
original Express implementation so the demo client works unchanged.
"""
from __future__ import annotations

import asyncio
import random
from datetime import datetime, timedelta, timezone
from typing import Any

import socketio
from fastapi.concurrency import run_in_threadpool

from .config import settings
from .db import supabase
from .local_store import store as local_store

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=(
        settings.cors_origins
        if settings.environment in {"staging", "production"}
        else ("*" if "*" in settings.cors_origins else settings.cors_origins)
    ),
    logger=False,
    engineio_logger=False,
)

# Default zones (fallback if the zones table is unreachable/empty).
DEFAULT_ZONES: list[dict[str, Any]] = [
    {"id": "Z1", "name": "Main Stage", "capacity": 2000, "density": 94},
    {"id": "Z2", "name": "North Entrance", "capacity": 800, "density": 68},
    {"id": "Z3", "name": "Food Court A", "capacity": 600, "density": 89},
    {"id": "Z4", "name": "Tech Expo Hall", "capacity": 1200, "density": 62},
    {"id": "Z5", "name": "Workshop Zone", "capacity": 400, "density": 28},
    {"id": "Z6", "name": "South Exit", "capacity": 600, "density": 18},
    {"id": "Z7", "name": "VIP Lounge", "capacity": 300, "density": 35},
    {"id": "Z8", "name": "Parking A", "capacity": 500, "density": 22},
    {"id": "Z9", "name": "First Aid", "capacity": 100, "density": 12},
    {"id": "Z10", "name": "Media Centre", "capacity": 200, "density": 55},
    {"id": "Z11", "name": "Food Court B", "capacity": 600, "density": 64},
    {"id": "Z12", "name": "Emergency Gate", "capacity": 400, "density": 15},
]

# In-memory simulation state — values overwritten on startup from DB.
# These defaults only apply if Supabase is completely unreachable.
zones: list[dict[str, Any]] = list(DEFAULT_ZONES)
live_crowd: int = 0  # Computed from DB zones in load_zones_from_db()


def _density_level(pct: int) -> str:
    if pct >= 80:
        return "critical"
    if pct >= 55:
        return "moderate"
    return "safe"


def _zone_payload(z: dict[str, Any]) -> dict[str, Any]:
    return {"id": z["id"], "density": z["density"], "level": _density_level(z["density"])}


def _crowd_payload() -> dict[str, Any]:
    return {"liveCrowd": live_crowd, "zones": [_zone_payload(z) for z in zones]}


async def load_zones_from_db() -> None:
    """Prefer real zones from Supabase; fall back to defaults."""
    global zones, live_crowd
    try:
        rows = supabase.select("zones", order="id", ascending=True)
        if rows:
            zones = [
                {
                    "id": r.get("id", ""),
                    "name": r.get("name", ""),
                    "capacity": r.get("capacity", 0),
                    "density": r.get("density", 0) or 0,
                }
                for r in rows
            ]
            live_crowd = sum(r["capacity"] * r["density"] // 100 for r in zones)
    except Exception:
        if settings.environment in {"staging", "production"}:
            raise
        # Keep defaults for the development simulation.


async def _simulate_tick() -> None:
    global live_crowd
    live_crowd = max(4000, live_crowd + random.randint(-12, 17))
    for z in zones:
        z["density"] = min(100, max(5, z["density"] + random.randint(-2, 3)))
        local_store.update("zones", {"density": z["density"]}, ("id", z["id"]))
        if _density_level(z["density"]) == "critical" and random.random() < 0.1:
            desc = f"{z['name']} reached {z['density']}% capacity — action required"
            alert = {
                "id": _new_uuid(),
                "type": "danger",
                "zone": z["name"],
                "title": "Critical Density Alert",
                "desc": desc,
                "description": desc,
                "time": _clock(),
                "resolved": False,
                "created_at": _iso_now(),
            }
            local_store.insert("alerts", {
                "id": alert["id"], "title": alert["title"], "zone": alert["zone"],
                "type": alert["type"], "description": desc, "resolved": False,
                "created_at": alert["created_at"],
            })
            await sio.emit("new_alert", alert)

    await _simulate_devices()
    await sio.emit("crowd_update", _crowd_payload())
    await sio.emit("device_update", {"devices": _active_device_rows()})


def _active_device_rows() -> list[dict[str, Any]]:
    return local_store.select(
        "attendee_locations",
        columns="device_id, latitude, longitude, zone_id, zone_name, updated_at",
        filters=[("updated_at", "gte", (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat())],
        limit=500,
    )


async def _simulate_devices() -> None:
    """Move a few simulated attendees each tick so GPS-driven views stay live."""
    rows = local_store.select("attendee_locations", limit=1000)
    if not rows:
        return
    changed: list[dict[str, Any]] = []
    for row in random.sample(rows, min(8, len(rows))):
        lat = (row.get("latitude") or 0) + random.uniform(-0.00022, 0.00022)
        lng = (row.get("longitude") or 0) + random.uniform(-0.00026, 0.00026)
        updated = local_store.update(
            "attendee_locations",
            {"latitude": lat, "longitude": lng, "updated_at": _iso_now()},
            ("id", row["id"]),
        )
        if updated:
            changed.append(updated[0])
    if changed:
        await sio.emit("device_positions", {"devices": changed})


async def simulation_loop() -> None:
    """Background task: push live updates every 4 seconds."""
    await asyncio.sleep(1)  # let zones load first
    while True:
        try:
            await _simulate_tick()
        except Exception:
            pass
        await asyncio.sleep(4)


# ── Socket.IO event handlers ────────────────────────────────────────
@sio.event
async def connect(sid: str, environ: dict, auth: Any) -> None:
    del environ
    if not isinstance(auth, dict):
        raise ConnectionRefusedError("Supabase Auth token is required.")
    token = auth.get("access_token")
    org_id = auth.get("organization_id")
    if not isinstance(token, str) or not token.strip():
        raise ConnectionRefusedError("Supabase Auth token is required.")
    if not isinstance(org_id, str) or not org_id.strip():
        raise ConnectionRefusedError("Organization is required.")
    try:
        from uuid import UUID
        from .deps import verify_supabase_access_token
        org_id = str(UUID(org_id))
        user = await verify_supabase_access_token(token)
        memberships = await run_in_threadpool(
            supabase.memberships_for_user, str(user["id"]), org_id
        )
    except Exception as exc:
        raise ConnectionRefusedError("Socket authentication failed.") from exc
    if not memberships or memberships[0].get("org_id") != org_id:
        raise ConnectionRefusedError("Organization membership is required.")
    role = memberships[0].get("role")
    if role not in {"owner", "admin", "staff"}:
        raise ConnectionRefusedError("Organization membership is invalid.")
    await sio.save_session(sid, {
        "user_id": str(user["id"]),
        "org_id": org_id,
        "role": role,
    })
    await sio.enter_room(sid, f"user:{user['id']}")
    await sio.enter_room(sid, f"org:{org_id}")


async def _recheck_socket_role(sid: str, allowed_roles: set[str]) -> dict[str, Any] | None:
    session = await sio.get_session(sid)
    user_id = session.get("user_id")
    org_id = session.get("org_id")
    if not user_id or not org_id:
        return None
    try:
        memberships = await run_in_threadpool(
            supabase.memberships_for_user, str(user_id), str(org_id)
        )
    except Exception:
        return None
    if not memberships or memberships[0].get("org_id") != org_id:
        return None
    role = memberships[0].get("role")
    if role not in allowed_roles:
        return None
    session["role"] = role
    await sio.save_session(sid, session)
    return session


@sio.event
async def staff_report(sid: str, data: dict[str, Any]) -> None:
    session = await _recheck_socket_role(sid, {"owner", "admin", "staff"})
    if not session:
        await sio.emit("authorization_error", {"event": "staff_report"}, to=sid)
        return
    if not isinstance(data, dict) or len(str(data)) > 16384:
        await sio.emit("validation_error", {"event": "staff_report"}, to=sid)
        return
    payload = dict(data or {})
    payload["timestamp"] = _iso_now()
    payload["sender_user_id"] = session["user_id"]
    payload["org_id"] = session["org_id"]
    await sio.emit(
        "staff_report_broadcast",
        payload,
        room=f"org:{session['org_id']}",
        skip_sid=sid,
    )


@sio.event
async def staff_dispatch(sid: str, data: dict[str, Any]) -> None:
    session = await _recheck_socket_role(sid, {"owner", "admin"})
    if not session:
        await sio.emit("authorization_error", {"event": "staff_dispatch"}, to=sid)
        return
    if not isinstance(data, dict) or len(str(data)) > 16384:
        await sio.emit("validation_error", {"event": "staff_dispatch"}, to=sid)
        return
    payload = dict(data)
    payload["sender_user_id"] = session["user_id"]
    payload["org_id"] = session["org_id"]
    await sio.emit(
        "staff_dispatch",
        payload,
        room=f"org:{session['org_id']}",
        skip_sid=sid,
    )


@sio.event
async def incident_resolved(sid: str, data: dict[str, Any]) -> None:
    session = await _recheck_socket_role(sid, {"owner", "admin"})
    if not session:
        await sio.emit("authorization_error", {"event": "incident_resolved"}, to=sid)
        return
    if not isinstance(data, dict) or not isinstance(data.get("id"), str):
        await sio.emit("validation_error", {"event": "incident_resolved"}, to=sid)
        return
    await sio.emit(
        "incident_resolved",
        {"id": data["id"], "org_id": session["org_id"]},
        room=f"org:{session['org_id']}",
        skip_sid=sid,
    )


@sio.event
async def disconnect(_sid: str) -> None:
    pass


# ── small helpers ───────────────────────────────────────────────────
def _new_uuid() -> str:
    import uuid

    return str(uuid.uuid4())


def _iso_now() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()


def _clock() -> str:
    from datetime import datetime

    return datetime.now().strftime("%I:%M %p").lstrip("0")