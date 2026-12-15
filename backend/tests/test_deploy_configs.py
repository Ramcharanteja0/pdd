from __future__ import annotations

import os
import unittest
from unittest.mock import PropertyMock, patch

import httpx
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.db import supabase_service_headers
from backend.app.main import _rate_windows, app
from backend.scripts.smoke_test_hosted import SmokeConfig, load_smoke_config, run_hosted_smoke


class DeployConfigTests(unittest.TestCase):
    def setUp(self) -> None:
        _rate_windows.clear()

    def test_production_rejects_wildcard_cors(self) -> None:
        with patch.dict(
            os.environ,
            {
                "APP_ENV": "production",
                "SUPABASE_URL": "https://example.supabase.co",
                "SUPABASE_ANON_KEY": "anon",
                "SUPABASE_SERVICE_ROLE_KEY": "service-role",
                "CORS_ORIGINS": "*",
                "ENABLE_SIMULATION": "false",
            },
            clear=False,
        ):
            s = Settings()
            with self.assertRaisesRegex(RuntimeError, "CORS_ORIGINS"):
                s.validate_startup()

    def test_health_returns_503_when_production_offline(self) -> None:
        from backend.app.db import SupabaseClient

        client = TestClient(app)
        with patch("backend.app.config.settings.environment", "production"), patch.object(
            SupabaseClient, "is_offline", new_callable=PropertyMock, return_value=True
        ):
            resp = client.get("/api/health")
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.json()["status"], "degraded")

    def test_smoke_script_validates_health_cors_and_web(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/api/health" and request.method == "GET":
                return httpx.Response(200, json={"status": "ok", "simulation_enabled": False})
            if request.url.path == "/api/postgrest/quotes":
                return httpx.Response(401, json={"detail": "Unauthorized"})
            if request.url.path == "/api/health" and request.method == "OPTIONS":
                return httpx.Response(
                    204,
                    headers={"access-control-allow-origin": "https://app.crowdiq.example"},
                )
            if str(request.url) == "https://app.crowdiq.example/":
                return httpx.Response(200, text="<!doctype html><html><body>CrowdIQ</body></html>")
            return httpx.Response(404)

        client = httpx.Client(transport=httpx.MockTransport(handler))
        cfg = SmokeConfig(
            api_url="https://api.crowdiq.example",
            web_url="https://app.crowdiq.example",
        )
        results = run_hosted_smoke(cfg, client=client)
        self.assertEqual(
            results,
            [
                "PASS api_health_ok",
                "PASS api_fail_closed_401",
                "PASS api_cors_locked_to_web",
                "PASS web_root_200",
            ],
        )

    def test_load_smoke_config_fails_closed_when_missing(self) -> None:
        with patch.dict(os.environ, {"SMOKE_API_URL": "", "SMOKE_WEB_URL": ""}, clear=False):
            with self.assertRaisesRegex(RuntimeError, "SMOKE_API_URL"):
                load_smoke_config()

    def test_supabase_service_headers_handles_sb_secret_and_jwt(self) -> None:
        secret_headers = supabase_service_headers("sb_secret_abc")
        self.assertEqual(secret_headers, {"apikey": "sb_secret_abc"})
        jwt_headers = supabase_service_headers("eyJhbGciOiJIUzI1NiJ9.payload.sig")
        self.assertEqual(
            jwt_headers,
            {
                "apikey": "eyJhbGciOiJIUzI1NiJ9.payload.sig",
                "Authorization": "Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
            },
        )

    def test_cors_preflight_allows_prefer_header_for_postgrest(self) -> None:
        client = TestClient(app)
        resp = client.options(
            "/api/postgrest/gallery_media",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type,prefer",
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("access-control-allow-origin"), "http://localhost:5173")


if __name__ == "__main__":
    unittest.main()
