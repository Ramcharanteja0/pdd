from __future__ import annotations

import os
import unittest
from unittest.mock import patch

import httpx

from scripts.smoke_all_features import FeatureSmokeConfig, format_table, load_config, run_all_features


class SmokeAllFeaturesTests(unittest.TestCase):
    def test_load_config_fails_closed_when_env_missing(self) -> None:
        with patch.dict(os.environ, {"STAGING_API_URL": "", "ORG_A_ID": "<value>"}, clear=False):
            with self.assertRaisesRegex(RuntimeError, "STAGING_API_URL"):
                load_config()

    def test_run_all_features_builds_table(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/api/health":
                return httpx.Response(200, json={"status": "ok"})
            if request.url.path == "/api/ai/status":
                return httpx.Response(200, json={"online": False})
            if request.url.path == "/api/auth/me":
                return httpx.Response(200, json={"id": "u1"})
            if request.url.path == "/api/orgs":
                return httpx.Response(200, json=[{"org_id": "org-a"}])
            if request.url.path == "/api/account/export":
                return httpx.Response(200, json={"user_id": "u1"})
            if request.url.path.startswith("/api/postgrest/"):
                if request.method == "GET" and request.headers.get("X-Organization-Id") == "org-b":
                    return httpx.Response(200, json=[])
                if request.method == "POST":
                    return httpx.Response(201, json=[{"id": "SMOKE-QT"}])
                if request.method in ("PATCH", "DELETE"):
                    return httpx.Response(200, json=[])
                return httpx.Response(200, json=[])
            return httpx.Response(404)

        client = httpx.Client(base_url="http://localhost:4000", transport=httpx.MockTransport(handler))
        cfg = FeatureSmokeConfig(
            api_url="http://localhost:4000",
            org_a_token="tok-a",
            org_a_id="org-a",
            org_b_token="tok-b",
            org_b_id="org-b",
        )
        rows, ok = run_all_features(cfg, client=client)
        self.assertTrue(ok)
        table = format_table(rows)
        self.assertIn("| Social Buzz | `/api/postgrest/social_posts` | GET | 200 |", table)


if __name__ == "__main__":
    unittest.main()
