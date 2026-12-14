import unittest
from unittest.mock import AsyncMock, Mock, patch

from httpx import ASGITransport, AsyncClient

from backend.app import deps, main
from backend.app.config import settings
from backend.app.db import BackendError

USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
OTHER_USER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
ORG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
ACCESS_TOKEN = "verified-test-token"


class AccountPrivacyRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_export_requires_auth_and_fails_closed_when_memberships_unverified(self):
        async with AsyncClient(
            transport=ASGITransport(app=main.app),
            base_url="http://test",
        ) as client:
            unauth = await client.get("/api/account/export")
        self.assertEqual(unauth.status_code, 401)

        user = {"id": USER_ID, "email": "owner@example.com"}
        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", set()),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                unverified = await client.get(
                    "/api/account/export",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
        self.assertEqual(unverified.status_code, 503)

    async def test_export_returns_verified_records_and_writes_org_audit_event(self):
        user = {"id": USER_ID, "email": "owner@example.com"}
        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(
                deps.supabase,
                "all_memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch.object(
                deps.supabase,
                "select_for_org",
                return_value=[{"id": "QT-1", "org_id": ORG_ID, "user_id": USER_ID}],
            ) as select_mock,
            patch("backend.app.routers.supabase.rpc", return_value="audit-1") as rpc_mock,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                resp = await client.get(
                    "/api/account/export",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["data"]["quotes"], [{"id": "QT-1", "org_id": ORG_ID, "user_id": USER_ID}])
        self.assertIn("checkins", body["unverified_tables_skipped"])
        select_mock.assert_called_once_with("quotes", ORG_ID, user_id=USER_ID)
        rpc_mock.assert_called_once()
        self.assertEqual(rpc_mock.call_args.args[0], "record_org_audit_event")
        self.assertEqual(rpc_mock.call_args.args[1]["p_action"], "account.exported")

    async def test_delete_account_blocks_sole_owner_with_other_members(self):
        user = {"id": USER_ID, "email": "owner@example.com"}
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_service_role_key", "service-key"),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "all_memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch.object(
                deps.supabase,
                "org_member_roles",
                return_value=[
                    {"user_id": USER_ID, "role": "owner"},
                    {"user_id": OTHER_USER_ID, "role": "staff"},
                ],
            ),
            patch("backend.app.routers.supabase.rpc") as rpc_mock,
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                resp = await client.delete(
                    "/api/account",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(resp.status_code, 409)
        rpc_mock.assert_not_called()
        http_client.delete.assert_not_called()

    async def test_delete_account_audits_and_deletes_supabase_auth_user(self):
        user = {"id": USER_ID, "email": "owner@example.com"}
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client
        http_client.delete.return_value = Mock(status_code=200)

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_service_role_key", "service-key"),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "all_memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch.object(
                deps.supabase,
                "org_member_roles",
                return_value=[{"user_id": USER_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.supabase.rpc", return_value="audit-2") as rpc_mock,
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                resp = await client.delete(
                    "/api/account",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["deleted_user_id"], USER_ID)
        rpc_mock.assert_called_once()
        self.assertEqual(rpc_mock.call_args.args[1]["p_action"], "account.deleted")
        http_client.delete.assert_awaited_once()
        self.assertIn(f"/auth/v1/admin/users/{USER_ID}", http_client.delete.call_args.args[0])

    async def test_delete_account_fails_closed_when_audit_rpc_fails(self):
        user = {"id": USER_ID, "email": "staff@example.com"}
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_service_role_key", "service-key"),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "all_memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch.object(
                deps.supabase,
                "org_member_roles",
                return_value=[{"user_id": USER_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.supabase.rpc", side_effect=BackendError(503, "RPC offline")),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                resp = await client.delete(
                    "/api/account",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(resp.status_code, 503)
        http_client.delete.assert_not_called()

    async def test_retention_purge_requires_admin_or_owner(self):
        staff = {"id": USER_ID, "email": "staff@example.com"}
        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=staff)),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.supabase.rpc") as rpc_mock,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                denied = await client.post(
                    "/api/retention/attendee-locations/purge",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
        self.assertEqual(denied.status_code, 403)
        rpc_mock.assert_not_called()

        owner = {"id": USER_ID, "email": "owner@example.com"}
        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=owner)),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.supabase.rpc", side_effect=[7, "audit-3"]) as rpc_mock,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                ok = await client.post(
                    "/api/retention/attendee-locations/purge",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["deleted_count"], 7)
        self.assertEqual(rpc_mock.call_count, 2)


if __name__ == "__main__":
    unittest.main()
