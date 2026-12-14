"""Pydantic request/response models providing input validation."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field

# ── Auth ────────────────────────────────────────────────────────────
class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    org: str = ""
    role: str = "Event Organizer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict[str, Any]


# ── Incidents ───────────────────────────────────────────────────────
class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    zone: str = ""
    type: str = "General"
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    description: str = ""


# ── Alerts ──────────────────────────────────────────────────────────
class AlertCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    zone: str = ""
    type: str = "warning"
    description: str = ""


# ── Staff ───────────────────────────────────────────────────────────
class DispatchCreate(BaseModel):
    staff_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)
    zone: str = ""


class StaffCreate(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    role: str = ""
    zone: str = ""
    status: str = "active"
    phone: str = ""
    avatar: str = ""


# ── Zones ───────────────────────────────────────────────────────────
class ZoneDensityUpdate(BaseModel):
    density: int = Field(..., ge=0, le=100)


class ZoneCreate(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    capacity: int = Field(..., ge=0)
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    radius_meters: int = Field(0, ge=0)
    density: int = Field(0, ge=0, le=100)


# ── Predictions / Automated actions ─────────────────────────────────
class AutomatedActionCreate(BaseModel):
    zone: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    description: str = ""
    triggered_by: str = "system"


# ── Attendee locations ──────────────────────────────────────────────
class AttendeeLocationUpsert(BaseModel):
    device_id: str = Field(..., min_length=1)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    accuracy: float | None = None
    zone_id: str | None = None
    zone_name: str | None = None


# ── Events ──────────────────────────────────────────────────────────
class EventUpsert(BaseModel):
    id: str = "current"
    name: str = "Untitled Event"
    venue: str = ""
    city: str = ""
    date: str = ""
    total_capacity: int = 5000
    venue_lat: float | None = None
    venue_lng: float | None = None


# ── Social Buzz & Scrapfly Scraper ──────────────────────────────────
class SocialScrapeRequest(BaseModel):
    hashtag: str = Field(..., min_length=2)
    limit: int = Field(default=10, ge=1, le=50)
    platforms: list[str] = Field(default_factory=lambda: ["bluesky", "mastodon", "web", "instagram"])
    scrapfly_api_key: str | None = None


class SocialPostCreate(BaseModel):
    author: str = Field(..., min_length=1)
    handle: str = Field(..., min_length=1)
    platform: str = "twitter"
    content: str = Field(..., min_length=1)
    sentiment: Literal["positive", "neutral", "negative"] = "positive"
    is_top_post: bool = False
    quote_worthy: bool = True
    theme: str = "Live Attendee Impression"


class SocialAnalyzeRequest(BaseModel):
    posts: list[dict[str, Any]] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)


class LocalImportRecord(BaseModel):
    model_config = {"extra": "forbid"}

    record_type: str = Field(..., min_length=1, max_length=64)
    stable_id: str | None = Field(default=None, min_length=1, max_length=255)
    seeded: bool = False
    payload: dict[str, Any] = Field(default_factory=dict)


class LocalImportRequest(BaseModel):
    model_config = {"extra": "forbid"}

    source: str = Field(default="local", min_length=1, max_length=32)
    records: list[LocalImportRecord] = Field(..., min_length=1, max_length=500)


class MembershipRoleUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    role: Literal["owner", "admin", "staff"]