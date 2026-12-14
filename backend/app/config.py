"""Application configuration loaded from environment variables."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# Load .env from the backend directory (this file's parent).
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings:
    """Centralised, typed access to environment configuration."""

    def __init__(self) -> None:
        self.environment: str = os.getenv("APP_ENV", "development").strip().lower()
        raw_supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        for suffix in ("/rest/v1", "/auth/v1"):
            if raw_supabase_url.endswith(suffix):
                raw_supabase_url = raw_supabase_url[: -len(suffix)]
        self.supabase_url: str = raw_supabase_url
        self.supabase_anon_key: str = os.getenv("SUPABASE_ANON_KEY", "")
        self.supabase_service_role_key: str = os.getenv(
            "SUPABASE_SERVICE_ROLE_KEY", ""
        )
        self.supabase_jwt_secret: str = os.getenv("SUPABASE_JWT_SECRET", "")
        self.supabase_jwt_issuer: str = os.getenv("SUPABASE_JWT_ISSUER", "").strip()
        if not self.supabase_jwt_issuer and self.supabase_url:
            self.supabase_jwt_issuer = f"{self.supabase_url}/auth/v1"
        self.supabase_jwt_audience: str = os.getenv(
            "SUPABASE_JWT_AUDIENCE", "authenticated"
        )
        self.verified_org_tables: set[str] = {
            table.strip()
            for table in os.getenv("VERIFIED_ORG_TABLES", "").split(",")
            if table.strip()
        }
        if self.environment in {"development", "test"}:
            self.supabase_anon_key = (
                self.supabase_anon_key or os.getenv("SUPABASE_KEY", "")
            )
            self.supabase_service_role_key = (
                self.supabase_service_role_key or os.getenv("SUPABASE_KEY", "")
            )

        self.jwt_secret: str = os.getenv("JWT_SECRET", "")
        self.jwt_algorithm: str = "HS256"
        self.jwt_expires_minutes: int = int(os.getenv("JWT_EXPIRES_MINUTES", "1440"))

        self.port: int = int(os.getenv("PORT", "4000"))
        # CORS: comma-separated list from CORS_ORIGINS (or ALLOWED_ORIGINS / FRONTEND_URL).
        raw_origins = (
            os.getenv("CORS_ORIGINS")
            or os.getenv("ALLOWED_ORIGINS")
            or os.getenv("FRONTEND_URL")
            or "http://localhost:5173,http://127.0.0.1:5173"
        )
        self.cors_origins: list[str] = [
            o.strip() for o in raw_origins.split(",") if o.strip()
        ]
        raw_simulation = os.getenv("ENABLE_SIMULATION")
        self.enable_simulation: bool = (
            raw_simulation.strip().lower() in {"1", "true", "yes"}
            if raw_simulation is not None
            else self.environment in {"development", "test"}
        )

        # Ollama local LLM integration
        self.ollama_url: str = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
        self.ollama_model: str = os.getenv("OLLAMA_MODEL", "llama3.2:3b")

        # Scrapfly Web Scraping Integration
        self.scrapfly_api_key: str = os.getenv("SCRAPFLY_API_KEY", "")

    @property
    def rest_url(self) -> str:
        """Base PostgREST endpoint for the configured project."""
        return f"{self.supabase_url}/rest/v1"

    @property
    def realtime_url(self) -> str:
        return f"{self.supabase_url}/realtime/v1"

    def validate_startup(self) -> None:
        """Fail fast rather than starting an unsafe or simulated production service."""
        if self.environment not in {"development", "test", "staging", "production"}:
            raise RuntimeError(
                "APP_ENV must be development, test, staging, or production"
            )
        if self.environment not in {"staging", "production"}:
            return

        errors = []
        if not self.supabase_url or not self.supabase_anon_key:
            errors.append("SUPABASE_URL and SUPABASE_ANON_KEY must be configured")
        if not self.supabase_service_role_key:
            errors.append("SUPABASE_SERVICE_ROLE_KEY must be configured")
        if not self.cors_origins or "*" in self.cors_origins:
            errors.append("CORS_ORIGINS must list the trusted production origins")
        if self.enable_simulation:
            errors.append("ENABLE_SIMULATION must be disabled in production")
        if errors:
            raise RuntimeError("Invalid production configuration: " + "; ".join(errors))


settings = Settings()