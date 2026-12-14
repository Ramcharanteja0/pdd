import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
import httpx
from httpx import ASGITransport, AsyncClient

from backend.app import deps, main, realtime
from backend.app.config import settings
from backend.app.db import BackendError, SupabaseClient, current_org_id
from backend.app.local_store import store as local_store

USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
ORG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
OTHER_ORG_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"


class OrganizationDependencyTests(unittest.IsolatedAsyncioTestCase):
    async def test_unverified_membership_table_fails_closed(self):
        user = {"id": USER_ID}
        with patch.object(settings, "verified_org_tables", set()):
            dependency = deps.get_current_org(user=user, requested_org_id=ORG_ID)
            with self.assertRaises(BackendError) as raised:
                await dependency.__anext__()

        self.assertEqual(raised.exception.status, 503)

    def test_membership_lookup_never_falls_back_to_demo_store(self):
        client = SupabaseClient(
            url="https://project.supabase.co",
            key="server-only-key",
        )
        with (
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch("backend.app.db.httpx.get", side_effect=httpx.ConnectError("offline")),
            patch.object(local_store, "select") as demo_select,
        ):
            with self.assertRaises(BackendError) as raised:
                client.memberships_for_user(USER_ID, ORG_ID)

        self.assertEqual(raised.exception.status, 503)
        demo_select.assert_not_called()

    async def test_requested_organization_requires_matching_membership(self):
        user = {"id": USER_ID, "app_metadata": {"role": "owner"}}
        with (
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(deps.supabase, "memberships_for_user", return_value=[]) as lookup,
        ):
            dependency = deps.get_current_org(user=user, requested_org_id=ORG_ID)
            with self.assertRaises(HTTPException) as raised:
                await dependency.__anext__()

        self.assertEqual(raised.exception.status_code, 403)
        lookup.assert_called_once_with(USER_ID, ORG_ID)

    async def test_membership_role_is_read_from_database_each_request(self):
        user = {"id": USER_ID, "app_metadata": {"role": "owner"}}
        roles = ["staff", "admin"]
        rows = [{"org_id": ORG_ID, "role": role} for role in roles]
        with (
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                side_effect=[[rows[0]], [rows[1]]],
            ) as lookup,
        ):
            resolved_roles = []
            for _ in roles:
                dependency = deps.get_current_org(user=user, requested_org_id=ORG_ID)
                membership = await dependency.__anext__()
                resolved_roles.append(membership["role"])
                self.assertEqual(current_org_id.get(), ORG_ID)
                await dependency.aclose()

        self.assertEqual(resolved_roles, roles)
        self.assertEqual(lookup.call_count, 2)

    async def test_multiple_memberships_require_explicit_org_selection(self):
        user = {"id": USER_ID}
        rows = [
            {"org_id": ORG_ID, "role": "owner"},
            {"org_id": OTHER_ORG_ID, "role": "staff"},
        ]
        with (
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(deps.supabase, "memberships_for_user", return_value=rows),
        ):
            dependency = deps.get_current_org(user=user, requested_org_id=None)
            with self.assertRaises(HTTPException) as raised:
                await dependency.__anext__()

        self.assertEqual(raised.exception.status_code, 400)

    async def test_staff_is_denied_admin_only_role_dependency(self):
        dependency = deps.require_org_roles("owner", "admin")
        membership = {"org_id": ORG_ID, "user_id": USER_ID, "role": "staff"}

        with self.assertRaises(HTTPException) as raised:
            await dependency(membership=membership)

        self.assertEqual(raised.exception.status_code, 403)


class FailClosedApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_missing_token_is_401_before_unverified_data_route(self):
        async with AsyncClient(
            transport=ASGITransport(app=main.app),
            base_url="http://test",
        ) as client:
            response = await client.get("/api/incidents")

        self.assertEqual(response.status_code, 401)

    async def test_unverified_table_route_fails_closed_after_authentication(self):
        user = {"id": USER_ID, "email": "user@example.com"}
        with (
            patch.object(settings, "verified_org_tables", set()),
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch("backend.app.routers.supabase.select") as table_select,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.get(
                    "/api/postgrest/incidents",
                    headers={"Authorization": "Bearer verified-test-token"},
                )

        self.assertEqual(response.status_code, 503)
        table_select.assert_not_called()

    async def test_auth_me_uses_the_locally_verified_user_without_data_access(self):
        user = {"id": USER_ID, "email": "user@example.com"}
        with patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.get(
                    "/api/auth/me",
                    headers={"Authorization": "Bearer verified-test-token"},
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"user": user})

    async def test_socket_handshake_is_rejected_until_org_authorization_is_ready(self):
        with self.assertRaises(ConnectionRefusedError):
            await realtime.connect("test-sid", {}, None)
