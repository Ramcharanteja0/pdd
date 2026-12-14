"""REST API routers for the CrowdIQ Python backend."""
from __future__ import annotations

import json
import hashlib
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, Response

from . import realtime
from .config import settings
from .db import BackendError, TABLE_OWNER_COLUMNS, current_user_id, supabase
from .deps import get_current_org, get_current_user, require_org_roles
from .schemas import (
    AlertCreate,
    AttendeeLocationUpsert,
    AutomatedActionCreate,
    DispatchCreate,
    EventUpsert,
    IncidentCreate,
    LoginRequest,
    RegisterRequest,
    StaffCreate,
    TokenResponse,
    ZoneCreate,
    ZoneDensityUpdate,
    SocialScrapeRequest,
    SocialPostCreate,
    SocialAnalyzeRequest,
    LocalImportRequest,
    MembershipRoleUpdate,
)

# ── shared helpers ─────────────────────────────────────────────────
def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clock() -> str:
    return datetime.now().strftime("%I:%M %p").lstrip("0")


def _db_error(exc: BackendError) -> HTTPException:
    return HTTPException(status_code=exc.status or 500, detail=exc.message)


def _get_user_id(user: dict[str, Any]) -> str | None:
    return user.get("id")


# ── Router factory ─────────────────────────────────────────────────
router = APIRouter()
_CLIENT_DATA_TABLES = set(TABLE_OWNER_COLUMNS) - {"checkin_sync"}
_ALLOWED_UPSERT_CONFLICT_COLUMNS: dict[str, set[str]] = {
    "attendee_locations": {"id", "device_id", "event_id"},
    "user_preferences": {"id", "preference_key"},
    "checkin_sync": {"id", "attendee_id"},
}
_RESERVED_QUERY_PARAMS = {"select", "order", "limit", "offset", "on_conflict"}
_OWNERSHIP_COLUMNS = {"owner_id", "user_id", "org_id", "created_by"}
_LOGICAL_FILTER_PARAMS = {"or", "and", "not.or", "not.and"}
_NON_FILTER_COLUMNS = _OWNERSHIP_COLUMNS | {"metadata", "items", "summary"}

_TABLE_SELECT_COLUMNS: dict[str, set[str]] = {
    "quotes": {
        "id", "user_id", "org_id", "client_name", "client_company", "client_email",
        "event_name", "event_date", "status", "items", "discount_percent", "tax_percent",
        "validity_date", "scope_of_work", "payment_terms", "notes", "accepted_at",
        "accepted_by", "metadata", "created_at",
    },
    "catalog_items": {
        "id", "user_id", "org_id", "name", "category", "unit", "rate",
        "description", "metadata", "created_at",
    },
    "portfolio_events": {
        "id", "user_id", "org_id", "name", "date", "revenue", "expenses",
        "checkin_rate", "attendees", "metadata", "created_at",
    },
    "gallery_media": {
        "id", "user_id", "org_id", "title", "url", "media_type",
        "event_name", "metadata", "created_at",
    },
    "social_posts": {
        "id", "user_id", "org_id", "author", "handle", "platform", "content",
        "likes", "reposts", "comments", "sentiment", "source", "metadata", "created_at",
    },
    "reports": {
        "id", "user_id", "org_id", "title", "event_name", "summary",
        "narrative", "metadata", "created_at",
    },
    "checkins": {
        "id", "user_id", "org_id", "name", "email", "phone", "ticket_type",
        "gate", "checked_in", "check_in_time", "is_walk_in", "metadata", "created_at",
    },
    "event_sessions": {
        "id", "user_id", "org_id", "title", "date", "start_time", "end_time",
        "venue", "owner", "status", "metadata", "created_at",
    },
    "event_tasks": {
        "id", "user_id", "org_id", "created_by", "event_id", "title", "details",
        "assignee_email", "due_at", "priority", "status", "handoff_note",
        "created_at", "updated_at",
    },
    "event_invoices": {
        "id", "user_id", "org_id", "quote_id", "event_name", "client_name",
        "client_company", "client_email", "invoice_type", "amount", "paid_amount",
        "status", "issue_date", "due_date", "paid_date", "payment_method",
        "transaction_ref", "notes", "currency", "metadata", "created_at", "updated_at",
    },
    "event_expenses": {
        "id", "user_id", "org_id", "event_name", "category", "vendor", "amount",
        "expense_date", "payment_status", "receipt_ref", "notes", "currency",
        "metadata", "created_at", "updated_at",
    },
    "user_preferences": {
        "id", "user_id", "org_id", "preference_key", "value", "updated_at",
    },
    "user_events": {
        "id", "user_id", "org_id", "name", "venue", "city", "event_date",
        "total_capacity", "latitude", "longitude", "metadata", "updated_at",
    },
    "zones": {
        "id", "owner_id", "user_id", "org_id", "name", "capacity", "density",
        "lat", "lng", "radius_meters", "created_at", "updated_at",
    },
    "events": {
        "id", "owner_id", "user_id", "org_id", "name", "venue", "city", "date",
        "event_date", "total_capacity", "venue_lat", "venue_lng", "created_at", "updated_at",
    },
    "attendee_locations": {
        "id", "owner_id", "user_id", "org_id", "device_id", "event_id",
        "latitude", "longitude", "accuracy", "zone_id", "zone_name",
        "created_at", "updated_at",
    },
    "sponsor_booths": {
        "id", "owner_id", "user_id", "org_id", "name", "brand_name", "tier",
        "impressions_count", "avg_dwell_minutes", "target_impressions",
        "zone_id", "created_at", "updated_at",
    },
    "event_pulse": {
        "id", "owner_id", "user_id", "org_id", "event_id", "hype_score",
        "sentiment_positive_pct", "trending_topic", "social_mentions_count",
        "active_complaints_count", "recorded_at", "created_at",
    },
    "automated_actions": {
        "id", "owner_id", "user_id", "org_id", "zone", "title", "description",
        "triggered_by", "created_at",
    },
    "incidents": {
        "id", "owner_id", "user_id", "org_id", "title", "zone", "type",
        "description", "severity", "status", "resolved_at", "created_at",
    },
    "alerts": {
        "id", "owner_id", "user_id", "org_id", "title", "zone", "type",
        "description", "resolved", "resolved_at", "created_at",
    },
    "staff": {
        "id", "owner_id", "user_id", "org_id", "name", "role", "zone",
        "status", "phone", "created_at",
    },
    "dispatch_log": {
        "id", "owner_id", "user_id", "org_id", "staff_id", "message",
        "sent_by", "created_at",
    },
    "predictions": {
        "id", "owner_id", "user_id", "org_id", "zone", "risk", "prediction",
        "action", "confidence", "created_at",
    },
}

_TABLE_FILTER_COLUMNS: dict[str, set[str]] = {
    table: cols - _NON_FILTER_COLUMNS
    for table, cols in _TABLE_SELECT_COLUMNS.items()
}

_TABLE_EMBED_ALLOWLIST: dict[str, set[str]] = {
    table: set()
    for table in _CLIENT_DATA_TABLES
}


@router.api_route(
    "/api/postgrest/{table}",
    methods=["GET", "HEAD", "POST", "PATCH", "DELETE"],
)
async def proxy_user_data(
    table: str,
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
    org: dict[str, str] = Depends(get_current_org),
) -> Response:
    """Proxy approved table operations through the server-only database key."""
    owner_column = TABLE_OWNER_COLUMNS.get(table)
    if table not in _CLIENT_DATA_TABLES or not owner_column:
        raise HTTPException(status_code=404, detail="Data resource not found.")
    if table not in settings.verified_org_tables:
        raise HTTPException(status_code=503, detail="Data table is not verified for API access.")
    if not settings.supabase_service_role_key:
        raise HTTPException(status_code=503, detail="Database service is not configured.")

    user_id = str(user["id"])
    query = list(request.query_params.multi_items())
    allowed_filters = _TABLE_FILTER_COLUMNS.get(table, set())
    allowed_select = _TABLE_SELECT_COLUMNS.get(table, set())

    for key, value in query:
        normalized_key = key.strip().lower()
        if normalized_key in _OWNERSHIP_COLUMNS or normalized_key.startswith("not.") and normalized_key[4:] in _OWNERSHIP_COLUMNS:
            raise HTTPException(status_code=400, detail="Ownership filters are server-managed.")
        if normalized_key in _LOGICAL_FILTER_PARAMS or normalized_key.startswith(("or(", "and(", "not.")):
            raise HTTPException(status_code=400, detail="Logical or negated filter expressions are not allowed.")
        if key == "select":
            _validate_select_columns(table, value)
        elif key == "order":
            _validate_order_clause(value, allowed_select)
        elif key == "limit":
            if not value.isdigit() or int(value) > 10_000:
                raise HTTPException(status_code=400, detail="Requested row limit is invalid or too large.")
        elif key == "offset":
            if not value.isdigit():
                raise HTTPException(status_code=400, detail="Requested offset is invalid.")
        elif key == "on_conflict":
            pass
        elif key not in _RESERVED_QUERY_PARAMS and key not in allowed_filters:
            raise HTTPException(status_code=400, detail="Filter column is not allowed.")

    if request.method == "POST":
        pass
    elif table == "event_tasks":
        if request.method == "DELETE" and org["role"] not in {"owner", "admin"}:
            query.append((owner_column, f"eq.{user_id}"))
    elif table == "user_preferences":
        query.append((owner_column, f"eq.{user_id}"))

    if request.method != "POST":
        query.append(("org_id", f"eq.{org['org_id']}"))

    raw_body = await request.body()
    if raw_body and request.method in {"POST", "PATCH"}:
        try:
            payload = json.loads(raw_body)
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise HTTPException(status_code=400, detail="Request body must be valid JSON.") from exc
        if request.method == "POST":
            rows = payload if isinstance(payload, list) else [payload]
            if not all(isinstance(row, dict) for row in rows):
                raise HTTPException(status_code=400, detail="Data rows must be JSON objects.")
            for row in rows:
                row[owner_column] = user_id
                row["user_id"] = user_id
                row["org_id"] = org["org_id"]
            raw_body = json.dumps(rows if isinstance(payload, list) else rows[0]).encode()
            conflict = next((value for key, value in query if key == "on_conflict"), None)
            if conflict is not None:
                allowed_conflict = _ALLOWED_UPSERT_CONFLICT_COLUMNS.get(table, {"id"})
                columns = [column.strip() for column in conflict.split(",") if column.strip()]
                if not columns or any(column not in allowed_conflict for column in columns):
                    raise HTTPException(status_code=400, detail="Unsupported upsert conflict target.")
                if table == "user_preferences" and owner_column not in columns:
                    columns.append(owner_column)
                if "org_id" not in columns:
                    columns.append("org_id")
                query = [
                    (key, value) for key, value in query if key != "on_conflict"
                ]
                query.append(("on_conflict", ",".join(columns)))
        elif isinstance(payload, dict):
            if "id" in payload:
                raise HTTPException(status_code=400, detail="Record IDs cannot be changed.")
            if owner_column in payload or "user_id" in payload or "org_id" in payload:
                raise HTTPException(status_code=403, detail="Record ownership cannot be changed.")
            payload.pop(owner_column, None)
            raw_body = json.dumps(payload).encode()
        else:
            raise HTTPException(status_code=400, detail="Update body must be a JSON object.")

    headers = {
        "apikey": settings.supabase_service_role_key,
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
    }
    for name in ("accept", "content-type", "prefer", "range", "if-match", "accept-profile", "content-profile"):
        value = request.headers.get(name)
        if value:
            headers[name] = value
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            upstream = await client.request(
                request.method,
                f"{settings.rest_url}/{table}",
                params=query,
                content=raw_body or None,
                headers=headers,
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Database service is unavailable.") from exc

    response_headers = {
        key: value
        for key, value in upstream.headers.items()
        if key.lower() in {"content-range", "preference-applied", "content-type"}
    }
    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=response_headers,
    )


def _validate_select_columns(table: str, columns: str) -> None:
    stripped = columns.strip()
    if stripped == "*":
        return
    allowed_columns = _TABLE_SELECT_COLUMNS.get(table, set())
    allowed_embeds = _TABLE_EMBED_ALLOWLIST.get(table, set())
    fields = [column.strip() for column in stripped.split(",")]
    if not fields:
        raise HTTPException(status_code=400, detail="Select columns cannot be empty.")
    for field in fields:
        if not field:
            raise HTTPException(status_code=400, detail="Select columns cannot be empty.")
        if any(ch in field for ch in ("(", ")", "!", ":", ".", "*")) or not (
            field.replace("_", "").isalnum() and field[0].isalpha()
        ):
            if field in allowed_embeds:
                continue
            raise HTTPException(status_code=400, detail="Embedded or computed columns are not allowed.")
        if field not in allowed_columns:
            raise HTTPException(status_code=400, detail="Requested column is not allowed.")


def _validate_order_clause(order: str, allowed_columns: set[str]) -> None:
    clauses = [item.strip() for item in order.split(",")]
    if not clauses or any(not clause for clause in clauses):
        raise HTTPException(status_code=400, detail="Order clause is invalid.")
    for clause in clauses:
        parts = clause.split(".")
        column = parts[0]
        if column not in allowed_columns:
            raise HTTPException(status_code=400, detail="Order column is not allowed.")
        if len(parts) > 1 and parts[1] not in {"asc", "desc"}:
            raise HTTPException(status_code=400, detail="Order direction is invalid.")
        if len(parts) > 2 and parts[2] not in {"nullsfirst", "nullslast"}:
            raise HTTPException(status_code=400, detail="Order null placement is invalid.")
        if len(parts) > 3:
            raise HTTPException(status_code=400, detail="Order clause is invalid.")


# ══ HEALTH ═════════════════════════════════════════════════════════
@router.get("/api/health")
def health() -> Any:
    from .config import settings
    from .db import supabase

    is_prod_like = settings.environment in {"staging", "production"}
    degraded = is_prod_like and supabase.is_offline
    payload = {
        "status": "degraded" if degraded else "ok",
        "time": _now_iso(),
        "backend": "python",
        "version": "1.0.0",
        "environment": settings.environment,
        "data_source": "demo" if supabase.is_offline else "supabase",
        "simulation_enabled": settings.enable_simulation,
        "verified_tables_count": len(settings.verified_org_tables),
    }
    if degraded:
        return JSONResponse(status_code=503, content=payload)
    return payload


# ══ AUTH ══════════════════════════════════════════════════════════
@router.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest) -> dict[str, Any]:
    raise HTTPException(
        status_code=410,
        detail="Create accounts through Supabase Auth.",
    )


@router.post("/api/auth/login")
def login(payload: LoginRequest) -> TokenResponse:
    raise HTTPException(
        status_code=410,
        detail="Sign in through Supabase Auth.",
    )


@router.get("/api/auth/me")
def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user}


@router.post("/api/import/local")
def import_local_records(
    payload: LocalImportRequest,
    membership: dict[str, str] = Depends(get_current_org),
) -> dict[str, Any]:
    """Import only confirmed user-created records; seeded records are excluded."""
    records: list[dict[str, Any]] = []
    for record in payload.records:
        if record.seeded:
            continue
        clean_payload = dict(record.payload)
        for owner_field in ("owner_id", "user_id", "org_id", "created_by"):
            clean_payload.pop(owner_field, None)
        canonical = json.dumps(
            {"record_type": record.record_type, "payload": clean_payload},
            sort_keys=True,
            separators=(",", ":"),
        )
        stable_id = record.stable_id or hashlib.sha256(canonical.encode()).hexdigest()
        records.append({
            "record_type": record.record_type,
            "stable_id": stable_id,
            "seeded": False,
            "payload": clean_payload,
        })

    if not records:
        return {"ok": True, "imported": 0, "duplicates": 0, "received": 0}

    try:
        result = supabase.rpc(
            "import_local_records",
            {
                "p_org_id": membership["org_id"],
                "p_user_id": membership["user_id"],
                "p_source": payload.source,
                "p_records": records,
            },
        )
    except BackendError as exc:
        raise _db_error(exc)
    return {"ok": True, **(result if isinstance(result, dict) else {})}


@router.patch("/api/organizations/memberships/{target_user_id}")
def change_org_membership(
    target_user_id: str,
    payload: MembershipRoleUpdate,
    membership: dict[str, str] = Depends(get_current_org),
) -> dict[str, Any]:
    if membership["role"] not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient organization role.")
    try:
        result = supabase.rpc(
            "change_org_membership",
            {
                "p_org_id": membership["org_id"],
                "p_actor_user_id": membership["user_id"],
                "p_target_user_id": target_user_id,
                "p_new_role": payload.role,
            },
        )
    except BackendError as exc:
        raise HTTPException(
            status_code=403 if exc.status in {400, 403} else exc.status,
            detail=exc.message,
        )
    return result if isinstance(result, dict) else {"ok": True}


def _record_audit_event(
    *,
    org_id: str,
    actor_user_id: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    before_state: dict[str, Any] | None = None,
    after_state: dict[str, Any] | None = None,
) -> None:
    supabase.rpc(
        "record_org_audit_event",
        {
            "p_org_id": org_id,
            "p_actor_user_id": actor_user_id,
            "p_action": action,
            "p_target_type": target_type,
            "p_target_id": target_id,
            "p_before_state": before_state,
            "p_after_state": after_state,
        },
    )


@router.get("/api/account/export")
def export_account_data(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Export the authenticated user's verified org memberships and records."""
    user_id = str(user["id"])
    try:
        memberships = supabase.all_memberships_for_user(user_id)
    except BackendError as exc:
        raise _db_error(exc)

    exportable_tables = sorted(_CLIENT_DATA_TABLES | {"checkin_sync"})
    exported_data: dict[str, list[dict[str, Any]]] = {}
    unverified_tables: list[str] = []

    for table in exportable_tables:
        if table not in settings.verified_org_tables:
            unverified_tables.append(table)
            continue
        rows: list[dict[str, Any]] = []
        for membership in memberships:
            org_id = str(membership.get("org_id") or "")
            if not org_id:
                continue
            try:
                rows.extend(supabase.select_for_org(table, org_id, user_id=user_id))
            except BackendError as exc:
                raise _db_error(exc)
        exported_data[table] = rows

    for membership in memberships:
        org_id = str(membership.get("org_id") or "")
        if not org_id:
            continue
        try:
            _record_audit_event(
                org_id=org_id,
                actor_user_id=user_id,
                action="account.exported",
                target_type="user",
                target_id=user_id,
                after_state={"tables_exported": sorted(exported_data.keys())},
            )
        except BackendError as exc:
            raise _db_error(exc)

    return {
        "ok": True,
        "exported_at": _now_iso(),
        "user": {"id": user_id, "email": user.get("email")},
        "memberships": memberships,
        "data": exported_data,
        "unverified_tables_skipped": unverified_tables,
    }


@router.delete("/api/account")
async def delete_account(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete the authenticated Supabase Auth account after org-ownership checks."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(status_code=503, detail="Account deletion service is not configured.")

    user_id = str(user["id"])
    try:
        memberships = supabase.all_memberships_for_user(user_id)
    except BackendError as exc:
        raise _db_error(exc)

    org_snapshots: list[tuple[str, str, int]] = []
    for membership in memberships:
        org_id = str(membership.get("org_id") or "")
        role = str(membership.get("role") or "")
        if not org_id:
            continue
        try:
            members = supabase.org_member_roles(org_id)
        except BackendError as exc:
            raise _db_error(exc)
        owner_count = sum(1 for member in members if member.get("role") == "owner")
        if role == "owner" and len(members) > 1 and owner_count <= 1:
            raise HTTPException(
                status_code=409,
                detail="Transfer organization ownership or remove other members before deleting your account.",
            )
        org_snapshots.append((org_id, role, len(members)))

    audited_org_ids: list[str] = []
    for org_id, role, member_count in org_snapshots:
        try:
            _record_audit_event(
                org_id=org_id,
                actor_user_id=user_id,
                action="account.deleted",
                target_type="user",
                target_id=user_id,
                before_state={"role": role, "member_count": member_count},
                after_state={"deleted": True},
            )
        except BackendError as exc:
            raise _db_error(exc)
        audited_org_ids.append(org_id)

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.delete(
                f"{settings.supabase_url}/auth/v1/admin/users/{user_id}",
                headers={
                    "apikey": settings.supabase_service_role_key,
                    "Authorization": f"Bearer {settings.supabase_service_role_key}",
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Authentication service is unavailable.") from exc

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="Account deletion failed at identity provider.")

    return {
        "ok": True,
        "deleted_user_id": user_id,
        "audited_org_ids": audited_org_ids,
    }


@router.post("/api/retention/attendee-locations/purge")
def purge_attendee_locations(
    membership: dict[str, str] = Depends(require_org_roles("owner", "admin")),
) -> dict[str, Any]:
    """Run the 24-hour retention cleanup for expired attendee_locations rows."""
    try:
        deleted_count = supabase.rpc(
            "purge_expired_attendee_locations",
            {"p_retention": "24 hours"},
        )
        _record_audit_event(
            org_id=membership["org_id"],
            actor_user_id=membership["user_id"],
            action="retention.attendee_locations_purged",
            target_type="attendee_locations",
            after_state={"deleted_count": deleted_count, "retention": "24 hours"},
        )
    except BackendError as exc:
        raise _db_error(exc)
    return {"ok": True, "deleted_count": deleted_count, "retention": "24 hours"}


@router.delete("/api/organizations/memberships/{target_user_id}")
def remove_org_membership(
    target_user_id: str,
    membership: dict[str, str] = Depends(get_current_org),
) -> dict[str, Any]:
    if membership["role"] not in {"owner", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient organization role.")
    try:
        result = supabase.rpc(
            "remove_org_membership",
            {
                "p_org_id": membership["org_id"],
                "p_actor_user_id": membership["user_id"],
                "p_target_user_id": target_user_id,
            },
        )
    except BackendError as exc:
        raise HTTPException(
            status_code=403 if exc.status in {400, 403} else exc.status,
            detail=exc.message,
        )
    return result if isinstance(result, dict) else {"ok": True}


def _record_audit_event(
    *,
    org_id: str,
    actor_user_id: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    before_state: dict[str, Any] | None = None,
    after_state: dict[str, Any] | None = None,
) -> None:
    supabase.rpc(
        "record_org_audit_event",
        {
            "p_org_id": org_id,
            "p_actor_user_id": actor_user_id,
            "p_action": action,
            "p_target_type": target_type,
            "p_target_id": target_id,
            "p_before_state": before_state,
            "p_after_state": after_state,
        },
    )


@router.get("/api/account/export")
def export_account_data(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Export the authenticated user's verified org memberships and records."""
    user_id = str(user["id"])
    try:
        memberships = supabase.all_memberships_for_user(user_id)
    except BackendError as exc:
        raise _db_error(exc)

    exportable_tables = sorted(_CLIENT_DATA_TABLES | {"checkin_sync"})
    exported_data: dict[str, list[dict[str, Any]]] = {}
    unverified_tables: list[str] = []

    for table in exportable_tables:
        if table not in settings.verified_org_tables:
            unverified_tables.append(table)
            continue
        rows: list[dict[str, Any]] = []
        for membership in memberships:
            org_id = str(membership.get("org_id") or "")
            if not org_id:
                continue
            try:
                rows.extend(supabase.select_for_org(table, org_id, user_id=user_id))
            except BackendError as exc:
                raise _db_error(exc)
        exported_data[table] = rows

    for membership in memberships:
        org_id = str(membership.get("org_id") or "")
        if not org_id:
            continue
        try:
            _record_audit_event(
                org_id=org_id,
                actor_user_id=user_id,
                action="account.exported",
                target_type="user",
                target_id=user_id,
                after_state={"tables_exported": sorted(exported_data.keys())},
            )
        except BackendError as exc:
            raise _db_error(exc)

    return {
        "ok": True,
        "exported_at": _now_iso(),
        "user": {"id": user_id, "email": user.get("email")},
        "memberships": memberships,
        "data": exported_data,
        "unverified_tables_skipped": unverified_tables,
    }


@router.delete("/api/account")
async def delete_account(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete the authenticated Supabase Auth account after org-ownership checks."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(status_code=503, detail="Account deletion service is not configured.")

    user_id = str(user["id"])
    try:
        memberships = supabase.all_memberships_for_user(user_id)
    except BackendError as exc:
        raise _db_error(exc)

    org_snapshots: list[tuple[str, str, int]] = []
    for membership in memberships:
        org_id = str(membership.get("org_id") or "")
        role = str(membership.get("role") or "")
        if not org_id:
            continue
        try:
            members = supabase.org_member_roles(org_id)
        except BackendError as exc:
            raise _db_error(exc)
        owner_count = sum(1 for member in members if member.get("role") == "owner")
        if role == "owner" and len(members) > 1 and owner_count <= 1:
            raise HTTPException(
                status_code=409,
                detail="Transfer organization ownership or remove other members before deleting your account.",
            )
        org_snapshots.append((org_id, role, len(members)))

    audited_org_ids: list[str] = []
    for org_id, role, member_count in org_snapshots:
        try:
            _record_audit_event(
                org_id=org_id,
                actor_user_id=user_id,
                action="account.deleted",
                target_type="user",
                target_id=user_id,
                before_state={"role": role, "member_count": member_count},
                after_state={"deleted": True},
            )
        except BackendError as exc:
            raise _db_error(exc)
        audited_org_ids.append(org_id)

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.delete(
                f"{settings.supabase_url}/auth/v1/admin/users/{user_id}",
                headers={
                    "apikey": settings.supabase_service_role_key,
                    "Authorization": f"Bearer {settings.supabase_service_role_key}",
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Authentication service is unavailable.") from exc

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="Account deletion failed at identity provider.")

    return {
        "ok": True,
        "deleted_user_id": user_id,
        "audited_org_ids": audited_org_ids,
    }


@router.post("/api/retention/attendee-locations/purge")
def purge_attendee_locations(
    membership: dict[str, str] = Depends(require_org_roles("owner", "admin")),
) -> dict[str, Any]:
    """Run the 24-hour retention cleanup for expired attendee_locations rows."""
    try:
        deleted_count = supabase.rpc(
            "purge_expired_attendee_locations",
            {"p_retention": "24 hours"},
        )
        _record_audit_event(
            org_id=membership["org_id"],
            actor_user_id=membership["user_id"],
            action="retention.attendee_locations_purged",
            target_type="attendee_locations",
            after_state={"deleted_count": deleted_count, "retention": "24 hours"},
        )
    except BackendError as exc:
        raise _db_error(exc)
    return {"ok": True, "deleted_count": deleted_count, "retention": "24 hours"}


# ══ LIVE CROWD (mirrors original Express demo) ═════════════════════
@router.get("/api/crowd/live")
def live_crowd() -> dict[str, Any]:
    if not settings.enable_simulation:
        try:
            zones = supabase.select("zones", order="id")
        except BackendError as exc:
            raise _db_error(exc)
        total = sum(
            round((zone.get("capacity") or 0) * (zone.get("density") or 0) / 100)
            for zone in zones
        )
        return {
            "liveCrowd": total,
            "zones": [
                {
                    **zone,
                    "level": realtime._density_level(zone.get("density") or 0),
                    "occupancy": round(
                        (zone.get("capacity") or 0) * (zone.get("density") or 0) / 100
                    ),
                }
                for zone in zones
            ],
            "timestamp": _now_iso(),
        }
    zones = [
        {
            **z,
            "level": realtime._density_level(z["density"]),
            "occupancy": round(z["capacity"] * z["density"] / 100),
        }
        for z in realtime.zones
    ]
    return {"liveCrowd": realtime.live_crowd, "zones": zones, "timestamp": _now_iso()}


# ══ INCIDENTS ══════════════════════════════════════════════════════
@router.get("/api/incidents")
def list_incidents(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("incidents", order="created_at", ascending=False)
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/incidents", status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    row = {
        "title": payload.title,
        "zone": payload.zone,
        "type": payload.type,
        "severity": payload.severity,
        "description": payload.description,
        "status": "open",
        "reported_by": _get_user_id(user),
    }
    try:
        created = supabase.insert("incidents", row)
    except BackendError as exc:
        raise _db_error(exc)
    incident = created[0]
    await realtime.sio.emit("new_incident", incident, to=f"user:{user['id']}")
    return incident


@router.patch("/api/incidents/{incident_id}/resolve")
async def resolve_incident(
    incident_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        updated = supabase.update(
            "incidents",
            {"status": "resolved", "resolved_at": _now_iso()},
            ("id", incident_id),
        )
    except BackendError as exc:
        raise _db_error(exc)
    if not updated:
        raise HTTPException(status_code=404, detail="Incident not found.")
    await realtime.sio.emit(
        "incident_resolved", {"id": incident_id}, to=f"user:{user['id']}"
    )
    return {"message": "Incident resolved.", "incident": updated[0]}


# ══ ALERTS ═════════════════════════════════════════════════════════
@router.get("/api/alerts")
def list_alerts(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("alerts", order="created_at", ascending=False, limit=50)
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/alerts", status_code=status.HTTP_201_CREATED)
async def create_alert(
    payload: AlertCreate,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    row = {
        "title": payload.title,
        "zone": payload.zone,
        "type": payload.type,
        "description": payload.description,
        "resolved": False,
    }
    try:
        created = supabase.insert("alerts", row)
    except BackendError as exc:
        raise _db_error(exc)
    alert = created[0]
    await realtime.sio.emit("new_alert", alert, to=f"user:{user['id']}")
    return alert


@router.patch("/api/alerts/{alert_id}/resolve")
async def resolve_alert(
    alert_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        updated = supabase.update(
            "alerts",
            {"resolved": True, "resolved_at": _now_iso()},
            ("id", alert_id),
        )
    except BackendError as exc:
        raise _db_error(exc)
    if not updated:
        raise HTTPException(status_code=404, detail="Alert not found.")
    await realtime.sio.emit(
        "alert_resolved", {"id": alert_id}, to=f"user:{user['id']}"
    )
    return {"message": "Alert resolved.", "alert": updated[0]}


# ══ STAFF ══════════════════════════════════════════════════════════
@router.get("/api/staff")
def list_staff(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("staff", order="name")
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/staff", status_code=status.HTTP_201_CREATED)
def create_staff(
    payload: StaffCreate,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        created = supabase.insert(
            "staff",
            {
                "id": payload.id,
                "name": payload.name,
                "role": payload.role,
                "zone": payload.zone,
                "status": payload.status,
                "phone": payload.phone,
                "avatar": payload.avatar,
            },
        )
    except BackendError as exc:
        raise _db_error(exc)
    return created[0]


@router.post("/api/staff/dispatch")
async def dispatch(
    payload: DispatchCreate,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    row = {
        "staff_id": payload.staff_id,
        "message": payload.message,
        "sent_by": _get_user_id(user),
    }
    try:
        created = supabase.insert("dispatch_log", row)
    except BackendError as exc:
        raise _db_error(exc)
    dispatch_event = {
        "id": created[0].get("id"),
        "staffId": payload.staff_id,
        "message": payload.message,
        "zone": payload.zone,
        "timestamp": _now_iso(),
    }
    await realtime.sio.emit(
        "staff_dispatch", dispatch_event, to=f"user:{user['id']}"
    )
    return {"message": "Task dispatched.", "dispatch": dispatch_event}


@router.get("/api/dispatch-log")
def list_dispatch_log(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("dispatch_log", order="created_at", ascending=False, limit=50)
    except BackendError as exc:
        raise _db_error(exc)


# ══ ZONES ══════════════════════════════════════════════════════════
@router.get("/api/zones")
def list_zones(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("zones", order="id")
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/zones", status_code=status.HTTP_201_CREATED)
def create_zone(
    payload: ZoneCreate,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        created = supabase.insert(
            "zones",
            {
                "id": payload.id,
                "name": payload.name,
                "capacity": payload.capacity,
                "lat": payload.lat,
                "lng": payload.lng,
                "radius_meters": payload.radius_meters,
                "density": payload.density,
            },
        )
    except BackendError as exc:
        raise _db_error(exc)
    return created[0]


@router.patch("/api/zones/{zone_id}/density")
def update_zone_density(
    zone_id: str,
    payload: ZoneDensityUpdate,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        updated = supabase.update("zones", {"density": payload.density}, ("id", zone_id))
    except BackendError as exc:
        raise _db_error(exc)
    if not updated:
        raise HTTPException(status_code=404, detail="Zone not found.")
    return updated[0]


# ══ PREDICTIONS ════════════════════════════════════════════════════
@router.get("/api/predictions")
def list_predictions(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("predictions", order="created_at", ascending=False, limit=20)
    except BackendError as exc:
        raise _db_error(exc)


@router.get("/api/predictions/live")
def live_predictions(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    """Generate live predictions from current zone density (mirrors JS logic)."""
    try:
        zones = supabase.select("zones", order="density", ascending=False)
    except BackendError as exc:
        raise _db_error(exc)

    predictions: list[dict[str, Any]] = []
    for zone in zones:
        density = zone.get("density") or 0
        capacity = zone.get("capacity") or 0
        count = round(capacity * density / 100)
        remaining = capacity - count

        if density >= 80:
            predictions.append(_prediction(
                f"live-{zone['id']}-critical", zone["name"], "HIGH",
                f"Zone at {density}% capacity ({count}/{capacity}). Risk of overcrowding within 15 minutes if inflow continues.",
                f"Deploy {max(1, round(count * 0.05))} staff to control entry. Open overflow areas and redirect foot traffic.",
                min(97, 70 + round(density * 0.3)),
            ))
        elif density >= 55:
            predictions.append(_prediction(
                f"live-{zone['id']}-moderate", zone["name"], "MEDIUM",
                f"Zone reaching {density}% capacity ({count}/{capacity}). Approaching crowd threshold — monitor closely.",
                f"Prepare {max(1, round(count * 0.03))} additional staff. Consider activating queue management.",
                min(90, 55 + round(density * 0.25)),
            ))
        elif density >= 30:
            predictions.append(_prediction(
                f"live-{zone['id']}-normal", zone["name"], "LOW",
                f"Zone at {density}% capacity ({count}/{capacity}). Comfortable occupancy with room for {remaining} more attendees.",
                "No action needed. Standard monitoring continues.",
                min(95, 80 + round(density * 0.1)),
            ))

    if not predictions:
        predictions.append(_prediction(
            "live-status", "All Zones", "LOW",
            f"All {len(zones)} zones below 30% capacity. No crowd concerns detected.",
            "Continue standard monitoring. System will auto-alert at 55% threshold.",
            95,
        ))
    return predictions[:5]


def _prediction(pred_id: str, zone: str, risk: str, text: str, action: str, confidence: int) -> dict[str, Any]:
    return {
        "id": pred_id,
        "zone": zone,
        "risk": risk,
        "prediction": text,
        "action": action,
        "confidence": confidence,
        "created_at": _now_iso(),
    }


# ══ AUTOMATED ACTIONS ══════════════════════════════════════════════
@router.get("/api/automated-actions")
def list_automated_actions(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    try:
        return supabase.select("automated_actions", order="created_at", ascending=False, limit=50)
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/automated-actions", status_code=status.HTTP_201_CREATED)
def create_automated_action(
    payload: AutomatedActionCreate,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        created = supabase.insert(
            "automated_actions",
            {
                "zone": payload.zone,
                "title": payload.title,
                "description": payload.description,
                "triggered_by": payload.triggered_by,
            },
        )
    except BackendError as exc:
        raise _db_error(exc)
    return created[0]


# ══ ATTENDEE LOCATIONS ═════════════════════════════════════════════
@router.post("/api/attendees/location", status_code=status.HTTP_201_CREATED)
def upsert_attendee_location(
    payload: AttendeeLocationUpsert,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    event_id = "current"
    try:
        existing = supabase.select_one(
            "attendee_locations",
            eq=("device_id", payload.device_id),
        )
    except BackendError:
        existing = None

    if existing:
        try:
            updated = supabase.update(
                "attendee_locations",
                {
                    "latitude": payload.latitude,
                    "longitude": payload.longitude,
                    "accuracy": payload.accuracy,
                    "zone_id": payload.zone_id,
                    "zone_name": payload.zone_name,
                    "updated_at": _now_iso(),
                },
                ("id", existing["id"]),
            )
        except BackendError as exc:
            raise _db_error(exc)
        return updated[0] if updated else {}

    try:
        created = supabase.insert(
            "attendee_locations",
            {
                "device_id": payload.device_id,
                "latitude": payload.latitude,
                "longitude": payload.longitude,
                "accuracy": payload.accuracy,
                "zone_id": payload.zone_id,
                "zone_name": payload.zone_name,
                "event_id": event_id,
            },
        )
    except BackendError as exc:
        raise _db_error(exc)
    return created[0]


@router.get("/api/attendees/locations")
def attendee_locations(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    from datetime import timedelta

    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    try:
        return supabase.select(
            "attendee_locations",
            filters=[("updated_at", "gte", cutoff)],
            eq=("event_id", "current"),
            limit=1000,
        )
    except BackendError as exc:
        raise _db_error(exc)


@router.get("/api/attendees/count-by-zone")
def count_by_zone(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    from datetime import timedelta

    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    try:
        rows = supabase.select(
            "attendee_locations",
            columns="zone_id, zone_name",
            filters=[("updated_at", "gte", cutoff)],
            eq=("event_id", "current"),
            limit=5000,
        )
    except BackendError as exc:
        raise _db_error(exc)

    counts: dict[str, dict[str, Any]] = {}
    for row in rows:
        key = row.get("zone_id") or "unknown"
        entry = counts.setdefault(key, {"zone_id": row.get("zone_id"), "zone_name": row.get("zone_name"), "count": 0})
        entry["count"] += 1
    return list(counts.values())


@router.delete("/api/attendees/{device_id}")
def remove_attendee(
    device_id: str,
    _: dict[str, Any] = Depends(get_current_user),
) -> JSONResponse:
    try:
        supabase.delete("attendee_locations", ("device_id", device_id))
    except BackendError as exc:
        raise _db_error(exc)
    return JSONResponse({"message": "Attendee removed."})


# ══ EVENTS ═════════════════════════════════════════════════════════
@router.get("/api/events")
def get_event(_: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    try:
        event = supabase.select_one("events", eq=("id", "current"))
    except BackendError as exc:
        raise _db_error(exc)
    if event:
        return event
    try:
        zones = supabase.select("zones", columns="capacity", limit=1000)
    except BackendError as exc:
        raise _db_error(exc)
    total_capacity = sum((z.get("capacity") or 0) for z in zones)
    return {
        "id": "current",
        "name": "Live Event",
        "venue": "Event Venue",
        "city": "",
        "total_capacity": total_capacity or 0,
    }


@router.post("/api/events")
def upsert_event(
    payload: EventUpsert,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        created = supabase.upsert(
            "events",
            {
                "id": payload.id,
                "name": payload.name,
                "venue": payload.venue,
                "city": payload.city,
                "date": payload.date,
                "total_capacity": payload.total_capacity,
                "venue_lat": payload.venue_lat,
                "venue_lng": payload.venue_lng,
                "updated_at": _now_iso(),
            },
            on_conflict="id",
        )
    except BackendError as exc:
        raise _db_error(exc)
    return created[0] if created else {}


# ══ ANALYTICS ══════════════════════════════════════════════════════
@router.get("/api/analytics/timeline")
def crowd_timeline(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    from datetime import timedelta

    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    try:
        rows = supabase.select(
            "attendee_locations",
            columns="created_at, updated_at, zone_id, zone_name",
            or_filters=[
                ("created_at", "gte", today.isoformat()),
                ("updated_at", "gte", today.isoformat()),
            ],
            eq=("event_id", "current"),
            limit=20000,
        )
    except BackendError as exc:
        raise _db_error(exc)

    hour_map: dict[str, dict[str, Any]] = {}
    for h in range(8, 23):
        key = f"{h:02d}:00"
        hour_map[key] = {"time": key, "attendees": 0, "checkins": 0, "active": 0}

    for row in rows:
        try:
            created_hour = datetime.fromisoformat(row.get("created_at")).hour
            created_key = f"{created_hour:02d}:00"
        except Exception:
            created_key = None
        if created_key in hour_map:
            hour_map[created_key]["checkins"] += 1
            hour_map[created_key]["attendees"] += 1

        updated_at = row.get("updated_at")
        if updated_at:
            try:
                updated_hour = datetime.fromisoformat(updated_at).hour
                updated_key = f"{updated_hour:02d}:00"
            except Exception:
                updated_key = None
            if updated_key in hour_map and updated_key != created_key:
                hour_map[updated_key]["active"] += 1
                hour_map[updated_key]["attendees"] += 1

    return sorted(hour_map.values(), key=lambda x: x["time"])


@router.get("/api/analytics/rolling-prediction")
def rolling_prediction(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    from datetime import timedelta

    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
    try:
        rows = supabase.select(
            "attendee_locations",
            columns="zone_name, created_at",
            filters=[("created_at", "gte", cutoff)],
            eq=("event_id", "current"),
            order="created_at",
            ascending=True,
            limit=20000,
        )
    except BackendError as exc:
        raise _db_error(exc)
    if not rows:
        return []

    windows: dict[str, dict[str, Any]] = {}
    for row in rows:
        try:
            ts = datetime.fromisoformat(row["created_at"]).timestamp()
        except Exception:
            continue
        window_key = int(ts // (5 * 60))
        zone = row.get("zone_name") or "Unknown"
        key = f"{zone}-{window_key}"
        if key not in windows:
            windows[key] = {"zone": zone, "window": window_key, "count": 0}
        windows[key]["count"] += 1

    zone_windows: dict[str, list[dict[str, Any]]] = {}
    for w in windows.values():
        zone_windows.setdefault(w["zone"], []).append(w)

    results = []
    for zone, wins in zone_windows.items():
        wins.sort(key=lambda x: x["window"])
        counts = [w["count"] for w in wins]
        n = len(counts)
        if n < 2:
            results.append({"zone": zone, "predicted": counts[0] or 0, "trend": "stable", "confidence": 50})
            continue
        x_mean = (n - 1) / 2
        y_mean = sum(counts) / n
        num = sum((x - x_mean) * (y - y_mean) for x, y in enumerate(counts))
        den = sum((x - x_mean) ** 2 for x in range(n))
        slope = num / den if den != 0 else 0
        predicted = max(0, round(y_mean + slope * 3))
        trend = "increasing" if slope > 0.5 else "decreasing" if slope < -0.5 else "stable"
        confidence = min(95, 50 + n * 8)
        results.append({
            "zone": zone, "predicted": predicted, "trend": trend,
            "confidence": confidence, "currentCount": counts[-1], "slope": round(slope, 4),
        })

    results.sort(key=lambda x: x["predicted"], reverse=True)
    return results


@router.get("/api/analytics/gps-h3")
def gps_for_h3(_: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    from datetime import timedelta

    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    try:
        rows = supabase.select(
            "attendee_locations",
            columns="device_id, latitude, longitude, accuracy, zone_name, updated_at",
            filters=[("updated_at", "gte", cutoff)],
            eq=("event_id", "current"),
            limit=5000,
        )
    except BackendError as exc:
        raise _db_error(exc)
    return [
        {
            "lat": r.get("latitude"),
            "lng": r.get("longitude"),
            "anon_token": r.get("device_id"),
            "accuracy": r.get("accuracy"),
            "zone_name": r.get("zone_name"),
            "updated_at": r.get("updated_at"),
        }
        for r in rows
    ]


@router.get("/api/analytics/zone-density-snapshot")
def zone_density_snapshot() -> list[dict[str, Any]]:
    """Sync live GPS counts into zones.density, then return the snapshot."""
    from datetime import timedelta

    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    try:
        locations = supabase.select(
            "attendee_locations",
            columns="zone_id",
            filters=[("updated_at", "gte", cutoff)],
            eq=("event_id", "current"),
            limit=5000,
        )
        zones = supabase.select("zones", columns="id, name, density, capacity", limit=1000)
    except BackendError as exc:
        raise _db_error(exc)

    counts: dict[str, int] = {}
    for loc in locations:
        zid = loc.get("zone_id")
        if zid:
            counts[zid] = counts.get(zid, 0) + 1

    snapshot = []
    for z in zones:
        count = counts.get(z["id"], 0)
        capacity = z.get("capacity") or 0
        density = min(100, round(count / capacity * 100)) if capacity > 0 else 0
        try:
            supabase.update("zones", {"density": density}, ("id", z["id"]))
        except BackendError as exc:
            raise _db_error(exc)
        snapshot.append({
            "zone": z.get("name"),
            "density": density,
            "capacity": capacity,
            "occupancy": round(capacity * density / 100),
        })
    return snapshot


# ══════════════════════════════════════════════════════════════════════════
# AI & OLLAMA STATUS
# ══════════════════════════════════════════════════════════════════════════
@router.get("/api/ai/status")
async def ai_status() -> dict[str, Any]:
    """Check if the local Ollama LLM engine is running and list models."""
    from .services.ollama_service import is_ollama_available, get_ollama_models
    from .config import settings

    online = await is_ollama_available()
    models = await get_ollama_models() if online else []
    return {
        "ollama_online": online,
        "endpoint": settings.ollama_url,
        "default_model": settings.ollama_model,
        "installed_models": models,
        "mode": "ollama_active" if online else "deterministic_fallback",
    }


# ══════════════════════════════════════════════════════════════════════════
# EVENT PULSE & VIRALITY ENGINE
# ══════════════════════════════════════════════════════════════════════════
@router.get("/api/pulse")
def get_event_pulse() -> dict[str, Any]:
    """Return the latest live event pulse metrics."""
    try:
        rows = supabase.select("event_pulse", order="recorded_at", ascending=False, limit=1)
        if rows:
            return rows[0]
    except BackendError as exc:
        raise _db_error(exc)

    return {
        "event_id": "current",
        "hype_score": 0,
        "sentiment_positive_pct": 0,
        "trending_topic": "",
        "social_mentions_count": 0,
        "active_complaints_count": 0,
        "recorded_at": _now_iso(),
    }


@router.post("/api/pulse")
def update_event_pulse(payload: dict[str, Any]) -> dict[str, Any]:
    """Upsert or log a new event pulse entry."""
    entry = {
        "event_id": payload.get("event_id", "current"),
        "hype_score": int(payload.get("hype_score", 75)),
        "sentiment_positive_pct": int(payload.get("sentiment_positive_pct", 85)),
        "trending_topic": payload.get("trending_topic", "#CrowdIQ"),
        "social_mentions_count": int(payload.get("social_mentions_count", 0)),
        "active_complaints_count": int(payload.get("active_complaints_count", 0)),
        "recorded_at": _now_iso(),
    }
    try:
        inserted = supabase.insert("event_pulse", entry)
        return inserted[0] if inserted else entry
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/ai/event-pulse/analyze")
async def analyze_pulse_ai(payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run Ollama / heuristic analysis on current pulse and telemetry."""
    from .services.ollama_service import analyze_event_pulse_with_ai

    # Fetch pulse data
    pulse = payload or {}
    if not pulse.get("hype_score"):
        try:
            rows = supabase.select("event_pulse", order="recorded_at", ascending=False, limit=1)
            pulse = rows[0] if rows else {}
        except BackendError as exc:
            raise _db_error(exc)

    # Gather context zones and alerts
    try:
        zones = supabase.select("zones", columns="id, name, density, capacity", limit=50)
    except BackendError as exc:
        raise _db_error(exc)
    try:
        alerts = supabase.select("alerts", eq=("resolved", False), limit=10)
    except BackendError as exc:
        raise _db_error(exc)

    analysis = await analyze_event_pulse_with_ai(pulse, recent_alerts=alerts, zones_data=zones)
    return analysis


# ══════════════════════════════════════════════════════════════════════════
# SPONSOR ROI & DWELL-TIME ANALYTICS
# ══════════════════════════════════════════════════════════════════════════
@router.get("/api/sponsors")
def list_sponsors() -> list[dict[str, Any]]:
    """Return all sponsored brand booths with dwell time and impressions."""
    try:
        booths = supabase.select("sponsor_booths", order="impressions_count", ascending=False)
        if booths:
            return booths
    except BackendError as exc:
        raise _db_error(exc)

    if settings.environment in {"staging", "production"} or booths:
        return booths

    return [
        {
            "id": "sp-1",
            "name": "Energy Lounge & Sampling",
            "brand_name": "Red Bull",
            "tier": "title",
            "impressions_count": 6840,
            "avg_dwell_minutes": 14.2,
            "target_impressions": 7500,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
        {
            "id": "sp-2",
            "name": "Silent Disco Arena",
            "brand_name": "Spotify",
            "tier": "platinum",
            "impressions_count": 5120,
            "avg_dwell_minutes": 22.5,
            "target_impressions": 5000,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
        {
            "id": "sp-3",
            "name": "Electrolyte Station & Chill Zone",
            "brand_name": "Monster Energy",
            "tier": "gold",
            "impressions_count": 3890,
            "avg_dwell_minutes": 8.4,
            "target_impressions": 4000,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
        {
            "id": "sp-4",
            "name": "Fast Sneaker Drop Pop-Up",
            "brand_name": "Nike Run Club",
            "tier": "silver",
            "impressions_count": 2940,
            "avg_dwell_minutes": 11.8,
            "target_impressions": 3500,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        },
    ]


@router.post("/api/sponsors")
def create_sponsor(payload: dict[str, Any]) -> dict[str, Any]:
    """Create a new sponsor brand booth."""
    entry = {
        "name": payload.get("name", "Brand Activation"),
        "brand_name": payload.get("brand_name", "Brand"),
        "tier": payload.get("tier", "gold"),
        "impressions_count": int(payload.get("impressions_count", 0)),
        "avg_dwell_minutes": float(payload.get("avg_dwell_minutes", 5.0)),
        "target_impressions": int(payload.get("target_impressions", 5000)),
        "zone_id": payload.get("zone_id"),
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
    }
    try:
        inserted = supabase.insert("sponsor_booths", entry)
        return inserted[0] if inserted else entry
    except BackendError as exc:
        raise _db_error(exc)


@router.patch("/api/sponsors/{booth_id}")
def update_sponsor(booth_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Update metrics or details for an existing sponsor booth."""
    payload["updated_at"] = _now_iso()
    try:
        updated = supabase.update("sponsor_booths", payload, eq=("id", booth_id))
        return updated[0] if updated else payload
    except BackendError as exc:
        raise _db_error(exc)


@router.delete("/api/sponsors/{booth_id}")
def delete_sponsor(booth_id: str) -> dict[str, Any]:
    """Remove a sponsor booth."""
    try:
        supabase.delete("sponsor_booths", eq=("id", booth_id))
        return {"deleted": True, "id": booth_id}
    except BackendError as exc:
        raise _db_error(exc)


@router.post("/api/ai/generate-sponsor-report")
async def generate_sponsor_report_endpoint(payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Generate an AI-powered executive sponsorship justification report."""
    from .services.ollama_service import generate_sponsor_report_with_ai

    payload = payload or {}
    brand_filter = payload.get("brand_name")
    event_name = payload.get("event_name", "CrowdIQ Live Fest")

    # Fetch booths from DB or fallback
    booths = list_sponsors()
    report = await generate_sponsor_report_with_ai(
        sponsor_booths=booths,
        event_name=event_name,
        filter_brand=brand_filter,
    )
    return report


# ══════════════════════════════════════════════════════════════════
# SOCIAL BUZZ — FREE PUBLIC API SOURCES
# ══════════════════════════════════════════════════════════════════

@router.get("/api/social-buzz/status")
def get_social_buzz_status() -> dict[str, Any]:
    """Describe the public data sources and Apify Instagram scraper used by Social Buzz."""
    import os
    has_apify = bool(os.getenv("APIFY_TOKEN", "").strip())
    return {
        "status": "online",
        "engine": "public-apis+apify",
        "sources": [
            {"name": "Instagram (Apify)", "endpoint": "api.apify.com/v2/acts", "requiresKey": True, "enabled": has_apify},
            {"name": "Bluesky", "endpoint": "api.bsky.app", "requiresKey": False, "enabled": True},
            {"name": "Mastodon", "endpoint": "mastodon.social", "requiresKey": False, "enabled": True},
            {"name": "Google News RSS", "endpoint": "news.google.com/rss", "requiresKey": False, "enabled": True},
        ],
        "timestamp": _now_iso(),
    }


@router.get("/api/social-buzz/instagram")
async def get_instagram_buzz(hashtag: str = "CrowdFest2026", limit: int = 10) -> dict[str, Any]:
    """Dedicated endpoint for Instagram posts via Apify (used by Web & Mobile)."""
    from .services.scrapfly_service import SocialBuzzScraper

    scraper = SocialBuzzScraper()
    posts = await scraper._fetch_instagram_apify(hashtag, limit)
    return {
        "hashtag": hashtag,
        "source": "instagram-apify",
        "count": len(posts),
        "posts": posts,
        "metrics": scraper._calculate_metrics(posts),
        "timestamp": _now_iso(),
    }


@router.post("/api/social-buzz/scrape")
async def scrape_social_buzz(req: SocialScrapeRequest) -> dict[str, Any]:
    """Fetch real public posts for a hashtag from free official APIs."""
    from .services.scrapfly_service import SocialBuzzScraper

    scraper = SocialBuzzScraper()
    try:
        return await scraper.scrape_hashtag_posts(
            hashtag=req.hashtag,
            limit=req.limit,
            platforms=req.platforms,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Fetch error: {str(exc)}")


@router.post("/api/social-buzz/analyze")
async def analyze_social_buzz_endpoint(req: SocialAnalyzeRequest) -> dict[str, Any]:
    """Analyze sentiment, discover themes, and extract quotes from scraped posts using Ollama or heuristics."""
    from .services.ollama_service import is_ollama_available, query_ollama

    posts = req.posts
    metrics = req.metrics

    total_mentions = metrics.get("totalMentions", len(posts))
    positive_pct = metrics.get("sentiment", {}).get("positivePct", 0)

    online = await is_ollama_available()
    if online:
        system = (
            "You are the CrowdIQ Event virality & social intelligence Copilot. "
            "Analyze attendee feedback and live scraped posts. "
            "Return valid JSON with keys: "
            "'sentimentSummary' (string), "
            "'themes' (array of {theme, mentions, sentiment, impact}), "
            "'topQuotes' (array of {quote, author, context})."
        )
        posts_sample = "\n".join(
            f"[{p.get('platform', 'web')}] @{p.get('handle', 'user')}: \"{p.get('content', '')}\""
            for p in posts[:8]
        )
        user_prompt = f"""
Event Social Telemetry:
Total Mentions: {total_mentions}
Positive Ratio: {positive_pct}%
Recent Attendee Posts:
{posts_sample}

Extract 4 key themes, sentiment synthesis, and 3 best attendee quotes in strict JSON format.
"""
        try:
            raw_text = await query_ollama(user_prompt, system=system)
            import json
            clean = raw_text.strip()
            if "```json" in clean:
                clean = clean.split("```json")[1].split("```")[0].strip()
            elif "```" in clean:
                clean = clean.split("```")[1].split("```")[0].strip()
            parsed = json.loads(clean)
            return {
                **parsed,
                "engine": "ollama",
                "analyzedAt": _now_iso(),
            }
        except Exception:
            pass

    # Deterministic fallback built only from the posts actually fetched.
    theme_counts: dict[str, int] = {}
    for post in posts:
        label = post.get("theme") or "General mentions"
        theme_counts[label] = theme_counts.get(label, 0) + 1

    themes = [
        {"theme": label, "mentions": count, "sentiment": "Mixed", "impact": "Observed in fetched posts"}
        for label, count in sorted(theme_counts.items(), key=lambda item: item[1], reverse=True)[:4]
    ]
    top_quotes = [
        {
            "quote": post.get("content", ""),
            "author": f"{post.get('author', 'Attendee')} ({post.get('handle', '@attendee')})",
            "context": post.get("theme", "Event Impression"),
        }
        for post in posts if post.get("content") and (post.get("quoteWorthy") or post.get("isTopPost"))
    ][:4]

    return {
        "themes": themes,
        "topQuotes": top_quotes,
        "sentimentSummary": (
            f"Analyzed {total_mentions} public posts from the latest fetch; "
            f"{positive_pct}% carried positive sentiment."
        ),
        "engine": "heuristic",
        "analyzedAt": _now_iso(),
    }


# ══ CHECKIN SYNC ════════════════════════════════════════════════════════════
@router.get("/api/checkin/sync")
def get_checkin_sync(_: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return the current user's persisted cross-device check-in state."""
    try:
        rows = supabase.select(
            "checkin_sync",
            columns="attendee_id, checked_in, check_in_time, gate",
            limit=5000,
        )
    except BackendError as exc:
        raise _db_error(exc)
    checkins = {
        row["attendee_id"]: {
            "checkedIn": row.get("checked_in", False),
            "checkInTime": row.get("check_in_time"),
            "gate": row.get("gate"),
        }
        for row in rows
    }
    return {"checkins": checkins, "count": len(checkins), "serverTime": _now_iso()}


@router.post("/api/checkin/sync")
async def post_checkin_sync(
    request: Request,
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Persist a check-in update for the authenticated organizer."""
    try:
        body = await request.json()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Request body must be valid JSON.") from exc
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Request body must be a JSON object.")
    attendee_id = body.get("id") or body.get("attendeeId")
    if not isinstance(attendee_id, str) or not attendee_id.strip():
        raise HTTPException(status_code=422, detail="Attendee id is required.")
    checked_in = body.get("checkedIn", True)
    if not isinstance(checked_in, bool):
        raise HTTPException(status_code=422, detail="checkedIn must be a boolean.")
    gate = body.get("gate") or "Main Gate 1"
    if not isinstance(gate, str):
        raise HTTPException(status_code=422, detail="gate must be a string.")
    entry = {
        "attendee_id": attendee_id.strip(),
        "checked_in": checked_in,
        "check_in_time": body.get("checkInTime") or _now_iso(),
        "gate": gate,
        "updated_at": _now_iso(),
    }
    try:
        saved = supabase.upsert(
            "checkin_sync",
            entry,
            on_conflict="attendee_id",
        )
    except BackendError as exc:
        raise _db_error(exc)
    return {"ok": True, "checkin": saved[0] if saved else entry}


@router.delete("/api/checkin/sync")
def reset_checkin_sync(_: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Clear only the current organizer's check-in sync rows."""
    try:
        supabase.delete_owned("checkin_sync")
    except BackendError as exc:
        raise _db_error(exc)
    return {"ok": True, "message": "Check-in sync state cleared."}
