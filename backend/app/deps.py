"""Shared FastAPI dependencies (current-user extraction)."""
from __future__ import annotations

import asyncio
import time
import uuid
from typing import Any, AsyncIterator

import httpx
import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .db import current_org_id, current_user_id, supabase

_bearer = HTTPBearer(auto_error=False)
_JWKS_CACHE_TTL_SECONDS = 300
_JWKS_UNKNOWN_KID_REFRESH_INTERVAL_SECONDS = 30
_JWKS_ALGORITHMS = {"RS256", "ES256", "ES384", "ES512", "EdDSA"}
_jwks_cache: dict[str, Any] | None = None
_jwks_cache_expires_at = 0.0
_jwks_cache_refreshed_at: float | None = None
_jwks_lock = asyncio.Lock()


async def _fetch_jwks() -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(
                f"{settings.supabase_url}/auth/v1/.well-known/jwks.json"
            )
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="JWT signing keys are unavailable.") from exc

    try:
        jwks = response.json()
    except ValueError as exc:
        raise HTTPException(status_code=503, detail="Invalid JWT signing-keys response.") from exc
    if not isinstance(jwks, dict) or not isinstance(jwks.get("keys"), list):
        raise HTTPException(status_code=503, detail="Invalid JWT signing-keys response.")
    return jwks


async def _get_jwks(*, force_refresh: bool = False) -> dict[str, Any]:
    global _jwks_cache, _jwks_cache_expires_at, _jwks_cache_refreshed_at

    now = time.monotonic()
    if _jwks_cache is not None and _jwks_cache_is_usable(now, force_refresh):
        return _jwks_cache

    async with _jwks_lock:
        now = time.monotonic()
        if _jwks_cache is not None and _jwks_cache_is_usable(now, force_refresh):
            return _jwks_cache
        _jwks_cache = await _fetch_jwks()
        _jwks_cache_refreshed_at = time.monotonic()
        _jwks_cache_expires_at = _jwks_cache_refreshed_at + _JWKS_CACHE_TTL_SECONDS
        return _jwks_cache


def _jwks_cache_is_usable(now: float, force_refresh: bool) -> bool:
    if _jwks_cache is None or now >= _jwks_cache_expires_at:
        return False
    if not force_refresh:
        return True
    return (
        _jwks_cache_refreshed_at is not None
        and now - _jwks_cache_refreshed_at < _JWKS_UNKNOWN_KID_REFRESH_INTERVAL_SECONDS
    )


async def _get_signing_key(token: str, algorithm: str) -> Any:
    if algorithm == "HS256":
        if not settings.supabase_jwt_secret:
            raise HTTPException(status_code=401, detail="Invalid access token.")
        return settings.supabase_jwt_secret

    if algorithm not in _JWKS_ALGORITHMS:
        raise HTTPException(status_code=401, detail="Invalid access token.")

    try:
        key_id = jwt.get_unverified_header(token).get("kid")
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid access token.") from exc
    if not isinstance(key_id, str) or not key_id:
        raise HTTPException(status_code=401, detail="Invalid access token.")

    for force_refresh in (False, True):
        jwks = await _get_jwks(force_refresh=force_refresh)
        for key_data in jwks["keys"]:
            if not isinstance(key_data, dict) or key_data.get("kid") != key_id:
                continue
            if key_data.get("alg") not in (None, algorithm):
                continue
            if key_data.get("use") not in (None, "sig"):
                continue
            key_ops = key_data.get("key_ops")
            if key_ops is not None and "verify" not in key_ops:
                continue
            try:
                return jwt.PyJWK.from_dict(key_data).key
            except jwt.PyJWTError:
                continue

    raise HTTPException(status_code=401, detail="Invalid access token.")


async def verify_supabase_access_token(token: str) -> dict[str, Any]:
    if not settings.supabase_url or not settings.supabase_jwt_issuer:
        raise HTTPException(status_code=503, detail="Authentication is not configured.")

    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid access token.") from exc
    algorithm = header.get("alg")
    if not isinstance(algorithm, str):
        raise HTTPException(status_code=401, detail="Invalid access token.")

    signing_key = await _get_signing_key(token, algorithm)
    try:
        claims = jwt.decode(
            token,
            signing_key,
            algorithms=[algorithm],
            audience=settings.supabase_jwt_audience,
            issuer=settings.supabase_jwt_issuer,
            options={"require": ["exp", "aud", "iss", "sub"]},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject:
        raise HTTPException(status_code=401, detail="Invalid access token.")
    return {
        "id": subject,
        "email": claims.get("email"),
        "user_metadata": claims.get("user_metadata", {}),
        "app_metadata": claims.get("app_metadata", {}),
    }


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict[str, Any]:
    """Return the Supabase Auth user verified for this request."""
    user = getattr(request.state, "user", None)
    if user:
        current_user_id.set(str(user["id"]))
        return user
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = await verify_supabase_access_token(credentials.credentials)
    current_user_id.set(str(user["id"]))
    return user


async def get_current_org(
    user: dict[str, Any] = Depends(get_current_user),
    requested_org_id: str | None = Header(default=None, alias="X-Organization-Id"),
) -> AsyncIterator[dict[str, str]]:
    """Resolve the selected organization from a freshly read membership row."""
    user_id = str(user["id"])
    if requested_org_id is not None:
        try:
            requested_org_id = str(uuid.UUID(requested_org_id))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid organization selector.") from exc

    memberships = await run_in_threadpool(
        supabase.memberships_for_user, user_id, requested_org_id
    )
    if requested_org_id is None:
        if not memberships:
            raise HTTPException(status_code=403, detail="No organization membership was found.")
        if len(memberships) > 1:
            raise HTTPException(
                status_code=400,
                detail="X-Organization-Id is required for users with multiple memberships.",
            )
        membership = memberships[0]
    else:
        if not memberships or memberships[0].get("org_id") != requested_org_id:
            raise HTTPException(status_code=403, detail="Organization membership is required.")
        membership = memberships[0]

    role = membership.get("role")
    org_id = membership.get("org_id")
    if role not in {"owner", "admin", "staff"} or not isinstance(org_id, str):
        raise HTTPException(status_code=403, detail="A valid organization membership is required.")

    token = current_org_id.set(org_id)
    try:
        yield {"org_id": org_id, "user_id": user_id, "role": role}
    finally:
        current_org_id.reset(token)


def require_org_roles(*allowed_roles: str):
    """Build a per-request dependency that checks the current membership role."""
    allowed = frozenset(allowed_roles)
    if not allowed or not allowed.issubset({"owner", "admin", "staff"}):
        raise ValueError("At least one valid organization role is required.")

    async def require_role(
        membership: dict[str, str] = Depends(get_current_org),
    ) -> dict[str, str]:
        if membership["role"] not in allowed:
            raise HTTPException(status_code=403, detail="Insufficient organization role.")
        return membership

    return require_role