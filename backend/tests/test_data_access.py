import unittest
from unittest.mock import Mock, patch

import httpx

from backend.app.config import settings
from backend.app.db import (
    TABLE_OWNER_COLUMNS,
    BackendError,
    SupabaseClient,
    current_org_id,
    current_user_id,
)
from backend.app.local_store import LocalStore, store as local_store


class SupabaseDataScopeTests(unittest.TestCase):
    def setUp(self):
        self.client = SupabaseClient(
            url="https://project.supabase.co",
            key="server-only-key",
        )
        self.user_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        self.org_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        self.verified_tables = patch.object(
            settings, "verified_org_tables", set(TABLE_OWNER_COLUMNS)
        )
        self.verified_tables.start()
        self.context_token = current_user_id.set(self.user_id)
        self.org_context_token = current_org_id.set(self.org_id)

    def tearDown(self):
        current_org_id.reset(self.org_context_token)
        current_user_id.reset(self.context_token)
        self.verified_tables.stop()

    @staticmethod
    def response(data):
        response = Mock(status_code=200)
        response.json.return_value = data
        return response

    @patch("backend.app.db.httpx.get")
    def test_select_always_filters_by_verified_owner(self, http_get):
        http_get.return_value = self.response([])

        self.client.select("incidents", eq=("id", "incident-1"))

        params = http_get.call_args.kwargs["params"]
        self.assertEqual(params["owner_id"], f"eq.{self.user_id}")
        self.assertEqual(params["org_id"], f"eq.{self.org_id}")
        self.assertEqual(params["id"], "eq.incident-1")

    @patch("backend.app.db.httpx.post")
    def test_insert_overwrites_client_supplied_owner(self, http_post):
        http_post.return_value = self.response([{"id": "i1"}])

        self.client.insert("incidents", {"owner_id": "another-user", "title": "Issue"})

        row = http_post.call_args.kwargs["json"][0]
        self.assertEqual(row["owner_id"], self.user_id)
        self.assertEqual(row["user_id"], self.user_id)
        self.assertEqual(row["org_id"], self.org_id)

    @patch("backend.app.db.httpx.post")
    def test_upsert_scopes_conflict_target_to_owner(self, http_post):
        http_post.return_value = self.response([{"id": "event"}])

        self.client.upsert("events", {"id": "current"}, on_conflict="id")

        params = http_post.call_args.kwargs["params"]
        self.assertEqual(params["on_conflict"], "id,owner_id")

    @patch("backend.app.db.httpx.post")
    def test_checkin_upsert_uses_composite_owner_conflict_key(self, http_post):
        http_post.return_value = self.response([{"attendee_id": "ATT-1001"}])

        self.client.upsert(
            "checkin_sync",
            {"attendee_id": "ATT-1001"},
            on_conflict="attendee_id",
        )

        payload = http_post.call_args.kwargs["json"][0]
        self.assertEqual(payload["user_id"], self.user_id)
        self.assertEqual(
            http_post.call_args.kwargs["params"]["on_conflict"],
            "attendee_id,user_id",
        )

    @patch("backend.app.db.httpx.delete")
    def test_delete_owned_filters_to_verified_owner(self, http_delete):
        http_delete.return_value = self.response([])

        self.client.delete_owned("checkin_sync")

        params = http_delete.call_args.kwargs["params"]
        self.assertEqual(params["user_id"], f"eq.{self.user_id}")
        self.assertEqual(params["org_id"], f"eq.{self.org_id}")

    def test_unverified_table_fails_closed_before_request(self):
        with (
            patch.object(settings, "verified_org_tables", set()),
            patch("backend.app.db.httpx.get") as http_get,
        ):
            with self.assertRaisesRegex(BackendError, "not verified"):
                self.client.select("incidents")

        http_get.assert_not_called()

    def test_owner_cannot_be_changed_by_update(self):
        with self.assertRaisesRegex(BackendError, "ownership cannot be changed"):
            self.client.update(
                "incidents",
                {"owner_id": "another-user"},
                ("id", "incident-1"),
            )

    def test_unlisted_table_is_not_accessible(self):
        with self.assertRaisesRegex(BackendError, "verified user"):
            self.client.select("users")

    def test_production_database_failure_does_not_use_demo_store(self):
        with (
            patch.object(settings, "environment", "production"),
            patch("backend.app.db.httpx.get", side_effect=httpx.ConnectError("offline")),
            patch.object(local_store, "select") as demo_select,
        ):
            with self.assertRaisesRegex(BackendError, "Database is unavailable"):
                self.client.select("incidents")

        demo_select.assert_not_called()

    def test_local_store_rejects_production_access(self):
        with patch.object(settings, "environment", "production"):
            production_store = LocalStore()
            self.assertEqual(production_store.tables, {})
            with self.assertRaisesRegex(RuntimeError, "disabled in this environment"):
                production_store.select("zones")

    @patch("backend.app.db.httpx.get")
    def test_memberships_lookup_uses_unquoted_uuids_and_logs_upstream_error(self, http_get):
        http_get.return_value = self.response([{"org_id": self.org_id, "role": "owner"}])
        with patch.object(settings, "verified_org_tables", {"memberships"}):
            rows = self.client.memberships_for_user(self.user_id, self.org_id)

        self.assertEqual(rows, [{"org_id": self.org_id, "role": "owner"}])
        params = http_get.call_args.kwargs["params"]
        self.assertEqual(params["user_id"], f"eq.{self.user_id}")
        self.assertEqual(params["org_id"], f"eq.{self.org_id}")

        bad_resp = Mock(status_code=400, text='{"code":"22P02","message":"invalid uuid"}')
        http_get.return_value = bad_resp
        with (
            patch.object(settings, "verified_org_tables", {"memberships"}),
            self.assertLogs("backend.app.db", level="ERROR") as logs,
            self.assertRaisesRegex(BackendError, "upstream 400"),
        ):
            self.client.memberships_for_user(self.user_id, self.org_id)
        self.assertIn("22P02", "\n".join(logs.output))

    def test_sb_keys_omit_bearer_authorization_header(self):
        from backend.app.db import supabase_service_headers

        for key in ("sb_secret_test", "sb_publishable_test"):
            headers = supabase_service_headers(key)
            self.assertEqual(headers["apikey"], key)
            self.assertNotIn("Authorization", headers)

        jwt_headers = supabase_service_headers("eyJ.payload.sig")
        self.assertEqual(jwt_headers["Authorization"], "Bearer eyJ.payload.sig")


if __name__ == "__main__":
    unittest.main()
