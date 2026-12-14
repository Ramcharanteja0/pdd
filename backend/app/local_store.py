"""In-memory fallback store used when Supabase is unreachable.

Every table the app reads/writes is seeded with realistic demo data so the
REST API (and therefore the UI) keeps working in real time, offline.
"""
from __future__ import annotations

import copy
import math
import random
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from .config import settings

VENUE_LAT = 28.6139
VENUE_LNG = 77.2090

ZONE_SEEDS = [
    ("Z1", "Main Stage", 2000, 94),
    ("Z2", "North Entrance", 800, 68),
    ("Z3", "Food Court A", 600, 89),
    ("Z4", "Tech Expo Hall", 1200, 62),
    ("Z5", "Workshop Zone", 400, 28),
    ("Z6", "South Exit", 600, 18),
    ("Z7", "VIP Lounge", 300, 35),
    ("Z8", "Parking A", 500, 22),
    ("Z9", "First Aid", 100, 12),
    ("Z10", "Media Centre", 200, 55),
    ("Z11", "Food Court B", 600, 64),
    ("Z12", "Emergency Gate", 400, 15),
]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ago(minutes: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat()


def _uid() -> str:
    return str(uuid.uuid4())


def _offset(index: int, spread: float = 0.0016) -> tuple[float, float]:
    angle = index * 2.39996
    radius = spread * (0.35 + math.sqrt(index) * 0.22)
    return VENUE_LAT + math.sin(angle) * radius, VENUE_LNG + math.cos(angle) * radius


def _seed_zones() -> list[dict[str, Any]]:
    rows = []
    for i, (zid, name, capacity, density) in enumerate(ZONE_SEEDS):
        lat, lng = _offset(i, 0.0014)
        rows.append({
            "id": zid,
            "name": name,
            "capacity": capacity,
            "density": density,
            "lat": lat,
            "lng": lng,
            "radius_meters": 55 + (i % 4) * 15,
            "created_at": _ago(600),
            "updated_at": _ago(1),
        })
    return rows


def _seed_attendees() -> list[dict[str, Any]]:
    rows = []
    for i in range(180):
        zone = ZONE_SEEDS[i % len(ZONE_SEEDS)][0]
        center_idx = i % len(ZONE_SEEDS)
        lat, lng = _offset(center_idx, 0.0014)
        jitter_lat = random.uniform(-0.00028, 0.00028)
        jitter_lng = random.uniform(-0.00034, 0.00034)
        rows.append({
            "id": _uid(),
            "device_id": f"sim-device-{i + 1:03d}",
            "latitude": lat + jitter_lat,
            "longitude": lng + jitter_lng,
            "accuracy": random.randint(4, 22),
            "zone_id": zone,
            "zone_name": ZONE_SEEDS[center_idx][1],
            "event_id": "current",
            "created_at": _ago(random.randint(30, 420)),
            "updated_at": _ago(random.uniform(0.05, 8)),
        })
    return rows


def _seed_incidents() -> list[dict[str, Any]]:
    data = [
        ("Crowd congestion at Main Stage front", "Main Stage", "crowd", "high", "open", 4),
        ("Water queue growing at Food Court A", "Food Court A", "supply", "medium", "open", 12),
        ("Medical assistance requested near North Entrance", "North Entrance", "medical", "critical", "open", 2),
        ("Barricade pressure rising on left flank", "Main Stage", "safety", "high", "resolved", 48),
        ("Gate 3 scanner offline", "North Entrance", "technical", "low", "resolved", 95),
    ]
    return [{
        "id": _uid(), "title": t, "zone": z, "type": ty, "severity": sev,
        "description": f"{t}. CrowdIQ operations team notified.",
        "status": st, "created_at": _ago(m), "resolved_at": _ago(max(0.5, m - 2)) if st == "resolved" else None,
    } for t, z, ty, sev, st, m in data]


def _seed_alerts() -> list[dict[str, Any]]:
    data = [
        ("Critical Density Alert", "Main Stage", "danger", "Main Stage reached 94% capacity — action required", False, 1),
        ("Surge detected near Food Court A", "Food Court A", "warning", "Inflow rate above threshold for 3 minutes", False, 3),
        ("Gate inflow imbalance", "North Entrance", "warning", "Entry rate 2.4x higher than South Exit", False, 6),
        ("VIP corridor clear", "VIP Lounge", "success", "Green corridor route confirmed", True, 18),
        ("Medical team dispatched", "North Entrance", "info", "First-aid runner en route", True, 25),
    ]
    return [{
        "id": _uid(), "title": t, "zone": z, "type": ty,
        "description": d, "desc": d, "resolved": res,
        "created_at": _ago(m), "resolved_at": _ago(max(0.5, m - 2)) if res else None,
    } for t, z, ty, d, res, m in data]


def _seed_staff() -> list[dict[str, Any]]:
    data = [
        ("ST-01", "Arjun Mehta", "Security Lead", "Main Stage", "on_duty"),
        ("ST-02", "Priya Sharma", "Crowd Marshal", "North Entrance", "on_duty"),
        ("ST-03", "Rahul Verma", "Medical Runner", "First Aid", "on_duty"),
        ("ST-04", "Sneha Iyer", "Volunteer Coordinator", "Food Court A", "available"),
        ("ST-05", "Karan Nair", "Gate Supervisor", "South Exit", "on_duty"),
        ("ST-06", "Ananya Rao", "VIP Escort", "VIP Lounge", "available"),
        ("ST-07", "Vikram Singh", "Technical Support", "Media Centre", "available"),
        ("ST-08", "Meera Joshi", "Safety Officer", "Tech Expo Hall", "on_duty"),
    ]
    return [{
        "id": sid, "name": n, "role": r, "zone": z, "status": s,
        "phone": f"+91 98{i:06d}", "avatar": "",
        "created_at": _ago(600),
    } for i, (sid, n, r, z, s) in enumerate(data)]


def _seed_sponsors() -> list[dict[str, Any]]:
    data = [
        ("sp-1", "Energy Lounge & Sampling", "Red Bull", "title", 6840, 14.2, 7500, "Z3"),
        ("sp-2", "Silent Disco Arena", "Spotify", "platinum", 5120, 22.5, 5000, "Z4"),
        ("sp-3", "Electrolyte Station & Chill Zone", "Monster Energy", "gold", 3890, 8.4, 4000, "Z11"),
        ("sp-4", "Fast Sneaker Drop Pop-Up", "Nike Run Club", "silver", 2940, 11.8, 3500, "Z8"),
    ]
    return [{
        "id": sid, "name": n, "brand_name": b, "tier": tier,
        "impressions_count": imp, "avg_dwell_minutes": dwell,
        "target_impressions": target, "zone_id": zid,
        "created_at": _ago(600), "updated_at": _ago(2),
    } for sid, n, b, tier, imp, dwell, target, zid in data]


class LocalStore:
    """Thread-safe in-memory PostgREST-like store with seeded demo data."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.tables: dict[str, list[dict[str, Any]]] = {}
        if settings.environment in {"development", "test"}:
            self.reset()

    @staticmethod
    def _ensure_demo_access_allowed() -> None:
        if settings.environment in {"staging", "production"}:
            raise RuntimeError("The in-memory demo store is disabled in this environment.")

    def reset(self) -> None:
        self._ensure_demo_access_allowed()
        with self._lock:
            from .security import hash_password
            self.tables = {
                "zones": _seed_zones(),
                "incidents": _seed_incidents(),
                "alerts": _seed_alerts(),
                "staff": _seed_staff(),
                "dispatch_log": [
                    {"id": _uid(), "staff_id": "ST-03", "message": "Report to North Entrance", "sent_by": "ops", "created_at": _ago(8)},
                    {"id": _uid(), "staff_id": "ST-01", "message": "Hold crowd at barricade", "sent_by": "ops", "created_at": _ago(21)},
                ],
                "predictions": [
                    {"id": _uid(), "zone": "Main Stage", "risk": "HIGH", "prediction": "Crowd exceeds safe threshold in 12 minutes", "action": "Open overflow area", "confidence": 92, "created_at": _ago(5)},
                    {"id": _uid(), "zone": "Food Court A", "risk": "MEDIUM", "prediction": "Queue length doubling", "action": "Open second counter", "confidence": 78, "created_at": _ago(11)},
                ],
                "automated_actions": [
                    {"id": _uid(), "zone": "Main Stage", "title": "Hydration announcement", "description": "Announced water stations on left flank", "triggered_by": "system", "created_at": _ago(7)},
                ],
                "attendee_locations": _seed_attendees(),
                "event_tasks": [],
                "events": [{
                    "id": "current", "name": "CrowdIQ Live Fest 2026", "venue": "Central Grounds",
                    "city": "New Delhi", "date": datetime.now().strftime("%Y-%m-%d"),
                    "total_capacity": 7600, "venue_lat": VENUE_LAT, "venue_lng": VENUE_LNG,
                    "created_at": _ago(900), "updated_at": _ago(2),
                }],
                "sponsor_booths": _seed_sponsors(),
                "event_pulse": [{
                    "id": _uid(), "event_id": "current", "hype_score": 88,
                    "sentiment_positive_pct": 91, "trending_topic": "#MainStageDrop / @EDM_Night",
                    "social_mentions_count": 1420, "active_complaints_count": 3,
                    "recorded_at": _ago(1),
                }],
                "users": [{
                    "id": "demo-user-001",
                    "name": "Demo Organizer",
                    "email": "demo@crowdiq.ai",
                    "password_hash": hash_password("demo1234"),
                    "org": "CrowdIQ Demo",
                    "role": "Event Organizer",
                    "created_at": _ago(900),
                }],
            }

    @staticmethod
    def _match(row: dict[str, Any], col: str, op: str, value: Any) -> bool:
        actual = row.get(col)
        if op == "eq":
            return actual == value
        if op == "neq":
            return actual != value
        if op == "in":
            values = value if isinstance(value, (list, tuple, set)) else str(value).strip("()").split(",")
            return actual in [str(v).strip().strip('"') for v in values]
        if actual is None:
            return False
        try:
            if op == "gte":
                return actual >= value
            if op == "gt":
                return actual > value
            if op == "lte":
                return actual <= value
            if op == "lt":
                return actual < value
        except TypeError:
            return False
        return False

    def _filter_rows(
        self,
        rows: list[dict[str, Any]],
        eq: tuple[str, Any] | None,
        filters: list[tuple[str, str, Any]] | None,
        or_filters: list[tuple[str, str, Any]] | None,
    ) -> list[dict[str, Any]]:
        out = rows
        if eq:
            out = [r for r in out if self._match(r, eq[0], "eq", eq[1])]
        for col, op, val in filters or []:
            out = [r for r in out if self._match(r, col, op, val)]
        if or_filters:
            out = [r for r in out if any(self._match(r, c, o, v) for c, o, v in or_filters)]
        return out

    @staticmethod
    def _project(row: dict[str, Any], columns: str, tables: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
        if columns == "*":
            return copy.deepcopy(row)
        requested = [c.strip() for c in columns.split(",") if c.strip()]
        result: dict[str, Any] = {}
        for col in requested:
            if "(" in col:
                # e.g. "staff:staff_id(name, role)" or "zones(name)"
                alias, _, rest = col.partition(":")
                table = alias if alias else rest.split("(")[0]
                fk = rest.split("(")[0] if alias else "id"
                key = rest.split("(")[0] if alias else "id"
                parent_value = row.get(fk if alias else key)
                match = next((r for r in tables.get(table, []) if str(r.get("id")) == str(parent_value)), None)
                result[alias or table] = copy.deepcopy(match) if match else None
            elif col in row:
                result[col] = copy.deepcopy(row[col])
        return result

    def select(
        self,
        table: str,
        columns: str = "*",
        order: str | None = None,
        ascending: bool = True,
        limit: int | None = None,
        eq: tuple[str, Any] | None = None,
        filters: list[tuple[str, str, Any]] | None = None,
        or_filters: list[tuple[str, str, Any]] | None = None,
    ) -> list[dict[str, Any]]:
        self._ensure_demo_access_allowed()
        with self._lock:
            rows = self._filter_rows(self.tables.setdefault(table, []), eq, filters, or_filters)
            if order:
                rows = sorted(rows, key=lambda r: (r.get(order) is None, r.get(order)), reverse=not ascending)
            if limit is not None:
                rows = rows[:limit]
            return [self._project(r, columns, self.tables) for r in rows]

    def insert(self, table: str, rows: list[dict[str, Any]] | dict[str, Any]) -> list[dict[str, Any]]:
        self._ensure_demo_access_allowed()
        if isinstance(rows, dict):
            rows = [rows]
        with self._lock:
            bucket = self.tables.setdefault(table, [])
            created = []
            for item in rows:
                row = copy.deepcopy(item)
                row.setdefault("id", _uid() if table not in ("events",) else "current")
                row.setdefault("created_at", _now())
                if "updated_at" in row or table in ("zones", "events", "sponsor_booths"):
                    row.setdefault("updated_at", _now())
                bucket.append(row)
                created.append(copy.deepcopy(row))
            return created

    def update(self, table: str, values: dict[str, Any], eq: tuple[str, Any]) -> list[dict[str, Any]]:
        self._ensure_demo_access_allowed()
        with self._lock:
            updated = []
            for row in self.tables.setdefault(table, []):
                if self._match(row, eq[0], "eq", eq[1]):
                    row.update(copy.deepcopy(values))
                    if "updated_at" in row:
                        row["updated_at"] = _now()
                    updated.append(copy.deepcopy(row))
            return updated

    def delete(self, table: str, eq: tuple[str, Any]) -> None:
        self._ensure_demo_access_allowed()
        with self._lock:
            self.tables[table] = [r for r in self.tables.setdefault(table, []) if not self._match(r, eq[0], "eq", eq[1])]

    def upsert(self, table: str, rows: list[dict[str, Any]], on_conflict: str) -> list[dict[str, Any]]:
        self._ensure_demo_access_allowed()
        if isinstance(rows, dict):
            rows = [rows]
        keys = [k.strip() for k in on_conflict.split(",")]
        result = []
        with self._lock:
            bucket = self.tables.setdefault(table, [])
            for item in rows:
                match = next((r for r in bucket if all(str(r.get(k)) == str(item.get(k)) for k in keys)), None)
                if match:
                    match.update(copy.deepcopy(item))
                    result.append(copy.deepcopy(match))
                else:
                    result.extend(self.insert(table, item))
        return result

    def summary(self) -> dict[str, int]:
        self._ensure_demo_access_allowed()
        with self._lock:
            return {name: len(rows) for name, rows in self.tables.items()}


store = LocalStore()
