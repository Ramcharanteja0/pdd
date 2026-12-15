from __future__ import annotations

import os
import time
import unittest
from unittest.mock import patch

import jwt
from fastapi.testclient import TestClient

from backend.app.main import app


def _make_real_shaped_jwt(secret: str, user_id: str = "11111111-1111-4111-8111-111111111111") -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": "authenticated",
        "iss": "https://zwevrtayrnwnrecrqvrm.supabase.co/auth/v1",
        "role": "authenticated",
        "email": "contract-test@example.test",
        "iat": now,
        "exp": now + 300,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


class ContractShapeTests(unittest.TestCase):
    def test_unauthenticated_error_returns_code_and_message(self) -> None:
        client = TestClient(app)
        resp = client.get("/api/postgrest/social_posts")
        self.assertEqual(resp.status_code, 401)
        body = resp.json()
        self.assertIn("code", body)
        self.assertIn("message", body)
        self.assertTrue(body["code"])
        self.assertTrue(body["message"])

    def test_real_jwt_missing_service_key_returns_503_code_and_message(self) -> None:
        secret = "test-contract-hmac-secret-at-least-32-bytes"
        token = _make_real_shaped_jwt(secret)
        client = TestClient(app)
        with (
            patch("backend.app.config.settings.supabase_jwt_secret", secret),
            patch("backend.app.config.settings.supabase_jwt_issuer", "https://zwevrtayrnwnrecrqvrm.supabase.co/auth/v1"),
            patch("backend.app.config.settings.supabase_service_role_key", ""),
            patch("backend.app.db.supabase.key", ""),
            patch("backend.app.config.settings.verified_org_tables", {"memberships", "social_posts"}),
        ):
            resp = client.get(
                "/api/postgrest/social_posts?select=*&order=created_at.desc",
                headers={"Authorization": f"Bearer {token}"},
            )
        self.assertEqual(resp.status_code, 503)
        body = resp.json()
        self.assertEqual(body.get("code"), "DB_503")
        self.assertIn("message", body)
        self.assertTrue(body["message"])

    @unittest.skipUnless(
        os.getenv("STAGING_SERVICE_ROLE_KEY")
        and os.getenv("ORG_A_BEARER_TOKEN")
        and os.getenv("ORG_A_ID")
        and os.getenv("ORG_A_ID") != "<value>",
        "Requires live STAGING_SERVICE_ROLE_KEY, ORG_A_BEARER_TOKEN, and ORG_A_ID",
    )
    def test_live_staging_list_endpoints_return_arrays(self) -> None:
        client = TestClient(app)
        headers = {
            "Authorization": f"Bearer {os.environ['ORG_A_BEARER_TOKEN']}",
            "X-Organization-Id": os.environ["ORG_A_ID"],
        }
        tables = [
            "social_posts",
            "quotes",
            "catalog_items",
            "portfolio_events",
            "reports",
            "event_tasks",
            "user_preferences",
            "user_events",
        ]
        with (
            patch("backend.app.config.settings.supabase_url", "https://zwevrtayrnwnrecrqvrm.supabase.co"),
            patch("backend.app.config.settings.supabase_service_role_key", os.environ["STAGING_SERVICE_ROLE_KEY"]),
            patch("backend.app.db.supabase.base_url", "https://zwevrtayrnwnrecrqvrm.supabase.co/rest/v1"),
            patch("backend.app.db.supabase.key", os.environ["STAGING_SERVICE_ROLE_KEY"]),
            patch(
                "backend.app.config.settings.verified_org_tables",
                {"organizations", "memberships", *tables},
            ),
        ):
            for table in tables:
                resp = client.get(f"/api/postgrest/{table}?select=*&order=created_at.desc", headers=headers)
                self.assertEqual(resp.status_code, 200, f"{table} returned {resp.status_code}: {resp.text}")
                self.assertIsInstance(resp.json(), list, f"{table} did not return a JSON array")


if __name__ == "__main__":
    unittest.main()
