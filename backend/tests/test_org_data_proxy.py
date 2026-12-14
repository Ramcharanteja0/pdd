import json
import unittest
from unittest.mock import AsyncMock, Mock, patch

from httpx import ASGITransport, AsyncClient

from backend.app import deps, main
from backend.app.config import settings

USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
ORG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
ACCESS_TOKEN = "verified-test-token"


class OrgDataProxyTests(unittest.IsolatedAsyncioTestCase):
    async def test_legacy_user_data_proxy_route_is_removed(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        with patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.get(
                    "/api/user-data/quotes",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(response.status_code, 404)

    async def test_org_table_request_scopes_reads_to_verified_org(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        upstream = Mock(status_code=200, content=b"[]", headers={"content-type": "application/json"})
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client
        http_client.request.return_value = upstream

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.get(
                    "/api/postgrest/quotes?select=id%2Cevent_name",
                    headers={
                        "Authorization": f"Bearer {ACCESS_TOKEN}",
                        "X-Organization-Id": ORG_ID,
                    },
                )

        self.assertEqual(response.status_code, 200)
        request = http_client.request.call_args
        self.assertEqual(request.args[0], "GET")
        self.assertEqual(request.args[1], "https://project.supabase.co/rest/v1/quotes")
        params = dict(request.kwargs["params"])
        self.assertEqual(params["org_id"], f"eq.{ORG_ID}")
        self.assertNotIn("user_id", params)

    async def test_org_table_insert_forces_owner_and_org_from_verified_context(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        upstream = Mock(status_code=201, content=b"[]", headers={"content-type": "application/json"})
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client
        http_client.request.return_value = upstream

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/api/postgrest/quotes",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={
                        "id": "QT-TEST",
                        "client_name": "Test",
                        "event_name": "Test",
                        "org_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                        "user_id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                    },
                )

        self.assertEqual(response.status_code, 201)
        body = json.loads(http_client.request.call_args.kwargs["content"].decode())
        self.assertEqual(body["user_id"], USER_ID)
        self.assertEqual(body["org_id"], ORG_ID)

    async def test_attendee_locations_device_id_upsert_scopes_conflict_to_org(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        upstream = Mock(status_code=201, content=b"[]", headers={"content-type": "application/json"})
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client
        http_client.request.return_value = upstream

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "attendee_locations"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/api/postgrest/attendee_locations?on_conflict=device_id",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={"device_id": "dev-1", "latitude": 13.0, "longitude": 80.0},
                )

        self.assertEqual(response.status_code, 201)
        params = dict(http_client.request.call_args.kwargs["params"])
        self.assertEqual(params["on_conflict"], "device_id,org_id")

    async def test_disallowed_on_conflict_target_is_rejected(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/api/postgrest/quotes?on_conflict=client_email",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={"id": "QT-TEST", "client_name": "Test", "event_name": "Test"},
                )

        self.assertEqual(response.status_code, 400)
        http_client.request.assert_not_called()

    async def test_org_table_update_rejects_ownership_changes(self):
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value={"id": USER_ID})),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.patch(
                    "/api/postgrest/quotes?id=eq.QT-TEST",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={"org_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc"},
                )

        self.assertEqual(response.status_code, 403)
        http_client.request.assert_not_called()

    async def test_cross_org_access_via_select_embeds_is_rejected(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                embed_resp = await client.get(
                    "/api/postgrest/quotes?select=*,organizations(*)",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                alias_embed_resp = await client.get(
                    "/api/postgrest/quotes?select=id,org:organizations(id)",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                polluted_select_resp = await client.get(
                    "/api/postgrest/quotes?select=id&select=organizations(*)",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(embed_resp.status_code, 400)
        self.assertEqual(alias_embed_resp.status_code, 400)
        self.assertEqual(polluted_select_resp.status_code, 400)
        http_client.request.assert_not_called()

    async def test_cross_org_access_via_or_and_client_org_id_filters_is_rejected(self):
        user = {"id": USER_ID, "email": "ram@example.com"}
        other_org = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
        http_client = AsyncMock()
        http_client.__aenter__.return_value = http_client

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships", "quotes"}),
            patch.object(settings, "supabase_service_role_key", "service-role-test-key"),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch("backend.app.routers.httpx.AsyncClient", return_value=http_client),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                or_resp = await client.get(
                    f"/api/postgrest/quotes?or=(org_id.eq.{other_org})",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                and_resp = await client.get(
                    f"/api/postgrest/quotes?and=(id.eq.1,org_id.eq.{other_org})",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                client_org_resp = await client.get(
                    f"/api/postgrest/quotes?org_id=eq.{other_org}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                negated_org_resp = await client.get(
                    f"/api/postgrest/quotes?not.org_id=eq.{ORG_ID}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                unlisted_col_resp = await client.get(
                    "/api/postgrest/quotes?select=id,secret_col",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )
                unlisted_filter_resp = await client.get(
                    "/api/postgrest/quotes?unknown_col=eq.1",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(or_resp.status_code, 400)
        self.assertEqual(and_resp.status_code, 400)
        self.assertEqual(client_org_resp.status_code, 400)
        self.assertEqual(negated_org_resp.status_code, 400)
        self.assertEqual(unlisted_col_resp.status_code, 400)
        self.assertEqual(unlisted_filter_resp.status_code, 400)
        http_client.request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
