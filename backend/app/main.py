"""FastAPI application bootstrap.

Serves both the REST API and the Socket.IO realtime layer on the same
port (default 4000) by mounting the socketio ASGI app on top of FastAPI.
"""
from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager
from collections import defaultdict

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from socketio import ASGIApp

from . import realtime
from .config import settings
from .db import BackendError, current_user_id
from .deps import verify_supabase_access_token
from .routers import router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load real zones and start the live simulation on startup."""
    settings.validate_startup()
    if settings.enable_simulation:
        await realtime.load_zones_from_db()
    task = asyncio.create_task(realtime.simulation_loop()) if settings.enable_simulation else None
    try:
        yield
    finally:
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="CrowdIQ Backend",
    version="1.0.0",
    description="Python (FastAPI + Socket.IO) backend for CrowdIQ. Persists to Supabase Postgres.",
    lifespan=lifespan,
)

# CORS — allow the Vite dev server / mobile app.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "HEAD", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Organization-Id",
        "Prefer",
        "Range",
        "If-Match",
        "Accept",
        "Accept-Profile",
        "Content-Profile",
        "apikey",
        "x-client-info",
    ],
)

app.include_router(router)

_PUBLIC_API_PATHS = {
    "/api/health",
    "/api/social-buzz/status",
    "/api/ai/status",
}

_RATE_LIMITS = {
    "/api/auth/login": (5, 60),
    "/api/auth/register": (5, 60),
    "/api/social-buzz/instagram": (10, 60),
    "/api/social-buzz/scrape": (10, 60),
    "/api/social-buzz/analyze": (10, 60),
    "/api/import/local": (10, 60),
    "/api/account/export": (5, 300),
    "/api/account": (3, 300),
    "/api/retention/attendee-locations/purge": (5, 60),
    "/api/ai/chat": (20, 60),
    "/api/ai/quote": (10, 60),
}
_rate_windows: dict[tuple[str, str], list[float]] = defaultdict(list)

def _rate_limit_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",", 1)[0].strip()
    return request.client.host if request.client else "unknown"


@app.middleware("http")
async def authenticate_api_requests(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > 1_048_576:
        return JSONResponse(status_code=413, content={"detail": "Request payload is too large."})

    limit_rule = _RATE_LIMITS.get(request.url.path)
    if limit_rule:
        limit, window_seconds = limit_rule
        key = (_rate_limit_key(request), request.url.path)
        now = time.monotonic()
        timestamps = [stamp for stamp in _rate_windows[key] if now - stamp < window_seconds]
        if len(timestamps) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Try again later."},
                headers={"Retry-After": str(window_seconds)},
            )
        timestamps.append(now)
        _rate_windows[key] = timestamps

    if not request.url.path.startswith("/api/") or request.method == "OPTIONS":
        return await call_next(request)
    if request.url.path in _PUBLIC_API_PATHS:
        return await call_next(request)

    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return JSONResponse(
            status_code=401,
            content={
                "code": "AUTH_REQUIRED",
                "message": "A Supabase Auth bearer token is required.",
                "detail": "A Supabase Auth bearer token is required.",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user = await verify_supabase_access_token(token.strip())
    except HTTPException as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "code": f"AUTH_{exc.status_code}",
                "message": str(exc.detail),
                "detail": exc.detail,
            },
            headers=exc.headers,
        )

    request.state.user = user
    context_token = current_user_id.set(str(user["id"]))
    try:
        return await call_next(request)
    finally:
        current_user_id.reset(context_token)


# ── Global error handling middleware ───────────────────────────────
@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "code": f"HTTP_{exc.status_code}",
            "message": str(exc.detail),
            "detail": exc.detail,
        },
        headers=exc.headers,
    )


@app.exception_handler(BackendError)
async def backend_error_handler(_: Request, exc: BackendError) -> JSONResponse:
    status_code = exc.status if 400 <= exc.status < 600 else 500
    return JSONResponse(
        status_code=status_code,
        content={"code": f"DB_{status_code}", "message": exc.message, "error": exc.message},
    )


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "code": "VALIDATION_ERROR",
            "message": "Validation failed.",
            "error": "Validation failed.",
            "details": exc.errors(),
        },
    )


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"code": "INTERNAL_ERROR", "message": "Internal server error.", "error": "Internal server error."},
    )


# The combined ASGI app that serves REST + Socket.IO.
socketio_app = ASGIApp(realtime.sio, other_asgi_app=app)