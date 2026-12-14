"""Server-side PostgREST client built on httpx.

Uses the server-only service-role key and fails closed unless each table and
the request's organization context have been verified.
"""
from __future__ import annotations

import logging
from contextvars import ContextVar
from typing import Any

import httpx

from .config import settings
from .local_store import store as local_store

logger = logging.getLogger(__name__)

current_user_id: ContextVar[str | None] = ContextVar("current_user_id", default=None)
current_org_id: ContextVar[str | None] = ContextVar("current_org_id", default=None)

TABLE_OWNER_COLUMNS = {
    "incidents": "owner_id",
    "alerts": "owner_id",
    "staff": "owner_id",
    "dispatch_log": "owner_id",
    "zones": "owner_id",
    "predictions": "owner_id",
    "automated_actions": "owner_id",
    "attendee_locations": "owner_id",
    "events": "owner_id",
    "sponsor_booths": "owner_id",
    "event_pulse": "owner_id",
    "event_tasks": "created_by",
    "quotes": "user_id",
    "catalog_items": "user_id",
    "portfolio_events": "user_id",
    "gallery_media": "user_id",
    "social_posts": "user_id",
    "reports": "user_id",
    "checkins": "user_id",
    "event_sessions": "user_id",
    "event_invoices": "user_id",
    "event_expenses": "user_id",
    "user_preferences": "user_id",
    "user_events": "user_id",
    "checkin_sync": "user_id",
}


class BackendError(Exception):
    """Raised for non-2xx responses from Supabase/PostgREST."""

    def __init__(self, status: int, message: str, detail: Any = None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.detail = detail


def supabase_service_headers(key: str, extra: dict[str, str] | None = None) -> dict[str, str]:
    """Build Supabase service headers for both legacy JWTs and sb_secret_ keys."""
    headers: dict[str, str] = {"apikey": key}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    if extra:
        headers.update(extra)
    return headers


class SupabaseClient:
    """Stateless client mirroring the Supabase JS API used by the frontend."""

    def __init__(self, url: str | None = None, key: str | None = None) -> None:
        self.base_url = (url or settings.supabase_url).rstrip("/") + "/rest/v1"
        self.key = key or settings.supabase_service_role_key
        self.timeout = httpx.Timeout(5.0)
        self._offline = False

    @staticmethod
    def _owner(table: str) -> tuple[str, str]:
        owner_column = TABLE_OWNER_COLUMNS.get(table)
        user_id = current_user_id.get()
        if not owner_column or not user_id:
            raise BackendError(401, "A verified user is required for database access.")
        if table not in settings.verified_org_tables:
            raise BackendError(503, "This data table is not verified for API access.")
        return owner_column, user_id

    @staticmethod
    def _organization(table: str) -> str:
        org_id = current_org_id.get()
        if not org_id:
            raise BackendError(403, "A verified organization membership is required.")
        if table not in settings.verified_org_tables:
            raise BackendError(503, "This data table is not verified for API access.")
        return org_id

    def _scope_params(self, table: str, params: dict[str, Any]) -> None:
        owner_column, user_id = self._owner(table)
        params[owner_column] = f"eq.{self._v(user_id)}"
        params["org_id"] = f"eq.{self._v(self._organization(table))}"

    def memberships_for_user(
        self, user_id: str, org_id: str | None = None
    ) -> list[dict[str, Any]]:
        """Read current membership rows without demo-store fallback or role caching."""
        if "memberships" not in settings.verified_org_tables:
            raise BackendError(503, "Organization memberships are not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")

        params: dict[str, str] = {
            "select": "org_id,role",
            "user_id": f"eq.{self._v(user_id)}",
            "limit": "2",
        }
        if org_id is not None:
            params["org_id"] = f"eq.{self._v(org_id)}"
        try:
            response = httpx.get(
                f"{self.base_url}/memberships",
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(
                503,
                f"Organization membership store is unavailable ({type(exc).__name__}).",
            ) from exc
        if response.status_code >= 400:
            raise BackendError(
                503,
                f"Organization membership store is unavailable (upstream {response.status_code}).",
            )
        try:
            rows = response.json()
        except ValueError as exc:
            raise BackendError(503, "Organization membership response is invalid.") from exc
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise BackendError(503, "Organization membership response is invalid.")
        return rows

    def all_memberships_for_user(self, user_id: str) -> list[dict[str, Any]]:
        """Read all organization memberships for a user without demo fallback."""
        if "memberships" not in settings.verified_org_tables:
            raise BackendError(503, "Organization memberships are not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        try:
            response = httpx.get(
                f"{self.base_url}/memberships",
                params={"select": "org_id,role", "user_id": f"eq.{self._v(user_id)}"},
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(
                503,
                f"Organization membership store is unavailable ({type(exc).__name__}).",
            ) from exc
        if response.status_code >= 400:
            raise BackendError(
                503,
                f"Organization membership store is unavailable (upstream {response.status_code}).",
            )
        rows = response.json()
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise BackendError(503, "Organization membership response is invalid.")
        return rows

    def org_member_roles(self, org_id: str) -> list[dict[str, Any]]:
        """List member user_ids and roles inside a single organization."""
        if "memberships" not in settings.verified_org_tables:
            raise BackendError(503, "Organization memberships are not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        try:
            response = httpx.get(
                f"{self.base_url}/memberships",
                params={"select": "user_id,role", "org_id": f"eq.{self._v(org_id)}"},
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(
                503,
                f"Organization membership store is unavailable ({type(exc).__name__}).",
            ) from exc
        if response.status_code >= 400:
            raise BackendError(
                503,
                f"Organization membership store is unavailable (upstream {response.status_code}).",
            )
        rows = response.json()
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise BackendError(503, "Organization membership response is invalid.")
        return rows

    def select_for_org(self, table: str, org_id: str, user_id: str | None = None) -> list[dict[str, Any]]:
        """Read verified org-scoped rows directly without demo fallback."""
        owner_column = TABLE_OWNER_COLUMNS.get(table)
        if table not in settings.verified_org_tables:
            raise BackendError(503, f"Table {table} is not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        params: dict[str, str] = {"select": "*", "org_id": f"eq.{self._v(org_id)}"}
        if user_id and owner_column:
            params[owner_column] = f"eq.{self._v(user_id)}"
        try:
            response = httpx.get(
                f"{self.base_url}/{table}",
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(503, "Database is unavailable.") from exc
        if response.status_code >= 400:
            self._raise(response)
        return response.json()

    def _fallback(self) -> Any:
        """Use seeded data only for development; production must not fake persistence."""
        if settings.environment in {"staging", "production"}:
            raise BackendError(503, "Database is unavailable; the operation was not persisted.")
        if not self._offline:
            self._offline = True
            logger.warning("Supabase unreachable — using the in-memory demo store for this request.")
        return local_store

    @property
    def is_offline(self) -> bool:
        return self._offline

    # ── HTTP helpers ───────────────────────────────────────────────
    def _headers(self, prefer: str = "return=representation") -> dict[str, str]:
        return supabase_service_headers(
            self.key,
            {
                "Content-Type": "application/json",
                "Prefer": prefer,
            },
        )

    def _raise(self, resp: httpx.Response) -> None:
        try:
            detail = resp.json()
        except Exception:
            detail = resp.text
        raise BackendError(resp.status_code, f"Supabase error: {detail}", detail)

    @staticmethod
    def _v(value: Any) -> str:
        """Quote a filter value so dots/colons/symbols don't break PostgREST parsing."""
        s = str(value)
        if s.isnumeric() or (s.replace(".", "", 1).isdigit() and s.count(".") <= 1):
            return s  # keep numbers bare
        return f'"{s}"'

    # ── Core operations ────────────────────────────────────────────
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
        url = f"{self.base_url}/{table}"
        params: dict[str, Any] = {"select": columns}
        if order:
            params["order"] = f"{order}.{'asc' if ascending else 'desc'}"
        if limit is not None:
            params["limit"] = str(limit)
        if eq:
            params[eq[0]] = f"eq.{self._v(eq[1])}"
        for col, op, val in filters or []:
            params[col] = f"{op}.{self._v(val)}"
        if or_filters:
            params["or"] = f"({','.join(f'{c}.{o}.{self._v(v)}' for c, o, v in or_filters)})"
        self._scope_params(table, params)
        try:
            resp = httpx.get(url, params=params, headers=self._headers(), timeout=self.timeout)
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
            return resp.json()
        except httpx.HTTPError:
            return self._fallback().select(table, columns, order, ascending, limit, eq, filters, or_filters)

    def select_one(
        self,
        table: str,
        eq: tuple[str, Any],
        columns: str = "*",
    ) -> dict[str, Any] | None:
        rows = self.select(table, columns=columns, eq=eq, limit=1)
        return rows

    def all_memberships_for_user(self, user_id: str) -> list[dict[str, Any]]:
        """Read all organization memberships for a user without demo fallback."""
        if "memberships" not in settings.verified_org_tables:
            raise BackendError(503, "Organization memberships are not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        try:
            response = httpx.get(
                f"{self.base_url}/memberships",
                params={"select": "org_id,role", "user_id": f"eq.{self._v(user_id)}"},
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(
                503,
                f"Organization membership store is unavailable ({type(exc).__name__}).",
            ) from exc
        if response.status_code >= 400:
            raise BackendError(
                503,
                f"Organization membership store is unavailable (upstream {response.status_code}).",
            )
        rows = response.json()
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise BackendError(503, "Organization membership response is invalid.")
        return rows

    def org_member_roles(self, org_id: str) -> list[dict[str, Any]]:
        """List member user_ids and roles inside a single organization."""
        if "memberships" not in settings.verified_org_tables:
            raise BackendError(503, "Organization memberships are not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        try:
            response = httpx.get(
                f"{self.base_url}/memberships",
                params={"select": "user_id,role", "org_id": f"eq.{self._v(org_id)}"},
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(
                503,
                f"Organization membership store is unavailable ({type(exc).__name__}).",
            ) from exc
        if response.status_code >= 400:
            raise BackendError(
                503,
                f"Organization membership store is unavailable (upstream {response.status_code}).",
            )
        rows = response.json()
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise BackendError(503, "Organization membership response is invalid.")
        return rows

    def select_for_org(self, table: str, org_id: str, user_id: str | None = None) -> list[dict[str, Any]]:
        """Read verified org-scoped rows directly without demo fallback."""
        owner_column = TABLE_OWNER_COLUMNS.get(table)
        if table not in settings.verified_org_tables:
            raise BackendError(503, f"Table {table} is not verified for API access.")
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        params: dict[str, str] = {"select": "*", "org_id": f"eq.{self._v(org_id)}"}
        if user_id and owner_column:
            params[owner_column] = f"eq.{self._v(user_id)}"
        try:
            response = httpx.get(
                f"{self.base_url}/{table}",
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise BackendError(503, "Database is unavailable.") from exc
        if response.status_code >= 400:
            self._raise(response)
        return response.json()[0] if rows else None

    def rpc(self, function_name: str, params: dict[str, Any]) -> Any:
        if not self.key:
            raise BackendError(503, "Database service is not configured.")
        try:
            response = httpx.post(
                f"{self.base_url.rsplit('/rest/v1', 1)[0]}/rest/v1/rpc/{function_name}",
                json=params,
                headers=self._headers(prefer="return=representation"),
                timeout=self.timeout,
            )
            if response.status_code >= 400:
                self._raise(response)
            return response.json()
        except httpx.HTTPError as exc:
            raise BackendError(503, "Database RPC is unavailable.") from exc

    def insert(self, table: str, rows: list[dict[str, Any]] | dict[str, Any]) -> list[dict[str, Any]]:
        if isinstance(rows, dict):
            rows = [rows]
        owner_column, user_id = self._owner(table)
        org_id = self._organization(table)
        rows = [
            {**row, owner_column: user_id, "user_id": user_id, "org_id": org_id}
            for row in rows
        ]
        url = f"{self.base_url}/{table}"
        try:
            resp = httpx.post(url, json=rows, headers=self._headers(), timeout=self.timeout)
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
            return resp.json()
        except httpx.HTTPError:
            return self._fallback().insert(table, rows)

    def update(
        self,
        table: str,
        values: dict[str, Any],
        eq: tuple[str, Any],
    ) -> list[dict[str, Any]]:
        url = f"{self.base_url}/{table}"
        params = {eq[0]: f"eq.{self._v(eq[1])}"}
        self._scope_params(table, params)
        owner_column, _ = self._owner(table)
        if owner_column in values or "user_id" in values or "org_id" in values:
            raise BackendError(403, "Record ownership cannot be changed.")
        if "id" in values:
            raise BackendError(400, "Record IDs cannot be changed.")
        try:
            resp = httpx.patch(url, json=values, params=params, headers=self._headers(), timeout=self.timeout)
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
            return resp.json()
        except httpx.HTTPError:
            return self._fallback().update(table, values, eq)

    def delete(self, table: str, eq: tuple[str, Any]) -> None:
        url = f"{self.base_url}/{table}"
        params = {eq[0]: f"eq.{self._v(eq[1])}"}
        self._scope_params(table, params)
        try:
            resp = httpx.delete(url, params=params, headers=self._headers(), timeout=self.timeout)
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
        except httpx.HTTPError:
            self._fallback().delete(table, eq)

    def delete_owned(self, table: str) -> None:
        """Delete all rows for the current user without removing other owners' data."""
        url = f"{self.base_url}/{table}"
        params: dict[str, Any] = {}
        self._scope_params(table, params)
        owner_column, user_id = self._owner(table)
        try:
            resp = httpx.delete(url, params=params, headers=self._headers(), timeout=self.timeout)
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
        except httpx.HTTPError:
            self._fallback().delete(table, (owner_column, user_id))

    def upsert(self, table: str, rows: list[dict[str, Any]], on_conflict: str) -> list[dict[str, Any]]:
        if isinstance(rows, dict):
            rows = [rows]
        owner_column, user_id = self._owner(table)
        org_id = self._organization(table)
        rows = [
            {**row, owner_column: user_id, "user_id": user_id, "org_id": org_id}
            for row in rows
        ]
        url = f"{self.base_url}/{table}"
        conflict_columns = [column.strip() for column in on_conflict.split(",") if column.strip()]
        if owner_column not in conflict_columns:
            conflict_columns.append(owner_column)
        params = {"on_conflict": ",".join(conflict_columns)}
        try:
            resp = httpx.post(
                url, json=rows, params=params,
                headers=self._headers(prefer="resolution=merge-duplicates,return=representation"),
                timeout=self.timeout,
            )
            if resp.status_code >= 400:
                self._raise(resp)
            self._offline = False
            return resp.json()
        except httpx.HTTPError:
            return self._fallback().upsert(table, rows, on_conflict)


# Module-level singleton shared across routers.
supabase = SupabaseClient()