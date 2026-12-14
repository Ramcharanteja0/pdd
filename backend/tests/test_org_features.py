import unittest
from unittest.mock import AsyncMock, patch

from httpx import ASGITransport, AsyncClient

from backend.app import deps, main, realtime
from backend.app.config import settings
from backend.app.db import BackendError

USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
TARGET_USER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
ORG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
ACCESS_TOKEN = "verified-test-token"


class ImportAndMembershipRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_import_local_skips_seeded_strips_owners_and_calls_rpc(self):
        user = {"id": USER_ID, "email": "owner@example.com"}
        rpc_result = {"batch_id": "b1", "imported": 1, "duplicates": 0, "received": 1}

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch("backend.app.routers.supabase.rpc", return_value=rpc_result) as rpc_mock,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/api/import/local",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={
                        "source": "web",
                        "records": [
                            {"record_type": "quote", "seeded": True, "payload": {"id": "seed-1"}},
                            {
                                "record_type": "quote",
                                "seeded": False,
                                "payload": {
                                    "id": "QT-1",
                                    "owner_id": "bad",
                                    "user_id": "bad",
                                    "org_id": "bad",
                                    "created_by": "bad",
                                    "event_name": "Live",
                                },
                            },
                        ],
                    },
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["imported"], 1)
        rpc_mock.assert_called_once()
        rpc_name, rpc_params = rpc_mock.call_args.args
        self.assertEqual(rpc_name, "import_local_records")
        self.assertEqual(rpc_params["p_org_id"], ORG_ID)
        self.assertEqual(rpc_params["p_user_id"], USER_ID)
        self.assertEqual(len(rpc_params["p_records"]), 1)
        sent_payload = rpc_params["p_records"][0]["payload"]
        self.assertEqual(sent_payload, {"id": "QT-1", "event_name": "Live"})
        self.assertTrue(rpc_params["p_records"][0]["stable_id"])

    async def test_import_local_all_seeded_short_circuits_without_rpc(self):
        user = {"id": USER_ID, "email": "owner@example.com"}

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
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
                response = await client.post(
                    "/api/import/local",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={
                        "source": "web",
                        "records": [{"record_type": "quote", "seeded": True, "payload": {"id": "s1"}}],
                    },
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"ok": True, "imported": 0, "duplicates": 0, "received": 0})
        rpc_mock.assert_not_called()

    async def test_staff_cannot_change_or_remove_membership(self):
        user = {"id": USER_ID, "email": "staff@example.com"}

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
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
                patch_resp = await client.patch(
                    f"/api/organizations/memberships/{TARGET_USER_ID}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={"role": "admin"},
                )
                del_resp = await client.delete(
                    f"/api/organizations/memberships/{TARGET_USER_ID}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(patch_resp.status_code, 403)
        self.assertEqual(del_resp.status_code, 403)
        rpc_mock.assert_not_called()

    async def test_owner_can_change_and_remove_membership_and_db_errors_fail_closed(self):
        user = {"id": USER_ID, "email": "owner@example.com"}

        with (
            patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(settings, "verified_org_tables", {"memberships"}),
            patch.object(
                deps.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "owner"}],
            ),
            patch(
                "backend.app.routers.supabase.rpc",
                side_effect=[
                    {"org_id": ORG_ID, "user_id": TARGET_USER_ID, "role": "admin"},
                    BackendError(400, "An organization must keep at least one owner"),
                ],
            ) as rpc_mock,
        ):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                ok_resp = await client.patch(
                    f"/api/organizations/memberships/{TARGET_USER_ID}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                    json={"role": "admin"},
                )
                blocked_resp = await client.delete(
                    f"/api/organizations/memberships/{TARGET_USER_ID}",
                    headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                )

        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.json()["role"], "admin")
        self.assertEqual(blocked_resp.status_code, 403)
        self.assertEqual(rpc_mock.call_count, 2)


class RateLimitAndPayloadTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        main._rate_windows.clear()

    def tearDown(self):
        main._rate_windows.clear()

    async def test_rate_limiting_returns_429_with_retry_after(self):
        user = {"id": USER_ID, "email": "user@example.com"}

        with patch.object(main, "verify_supabase_access_token", new=AsyncMock(return_value=user)):
            async with AsyncClient(
                transport=ASGITransport(app=main.app),
                base_url="http://test",
            ) as client:
                statuses = []
                for _ in range(6):
                    resp = await client.post(
                        "/api/auth/login",
                        headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
                        json={"email": "a@b.com", "password": "secret"},
                    )
                    statuses.append(resp.status_code)
                    last_resp = resp

        self.assertEqual(statuses[:5], [410, 410, 410, 410, 410])
        self.assertEqual(statuses[5], 429)
        self.assertEqual(last_resp.headers.get("retry-after"), "60")

    async def test_oversized_content_length_returns_413(self):
        async with AsyncClient(
            transport=ASGITransport(app=main.app),
            base_url="http://test",
        ) as client:
            resp = await client.post(
                "/api/auth/login",
                headers={"content-length": "2000000"},
            )

        self.assertEqual(resp.status_code, 413)


class RealtimeAuthorizationTests(unittest.IsolatedAsyncioTestCase):
    async def test_socket_connect_validates_token_and_org_membership(self):
        save_session = AsyncMock()
        enter_room = AsyncMock()
        user = {"id": USER_ID, "email": "staff@example.com"}

        with (
            patch("backend.app.deps.verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(
                realtime.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
            patch.object(realtime.sio, "save_session", save_session),
            patch.object(realtime.sio, "enter_room", enter_room),
        ):
            await realtime.connect(
                "sid-1",
                {},
                {"access_token": ACCESS_TOKEN, "organization_id": ORG_ID},
            )

        save_session.assert_awaited_once_with(
            "sid-1",
            {"user_id": USER_ID, "org_id": ORG_ID, "role": "staff"},
        )
        self.assertEqual(
            [call.args for call in enter_room.await_args_list],
            [("sid-1", f"user:{USER_ID}"), ("sid-1", f"org:{ORG_ID}")],
        )

    async def test_socket_connect_rejects_missing_membership(self):
        user = {"id": USER_ID, "email": "outsider@example.com"}
        with (
            patch("backend.app.deps.verify_supabase_access_token", new=AsyncMock(return_value=user)),
            patch.object(realtime.supabase, "memberships_for_user", return_value=[]),
        ):
            with self.assertRaises(ConnectionRefusedError):
                await realtime.connect(
                    "sid-2",
                    {},
                    {"access_token": ACCESS_TOKEN, "organization_id": ORG_ID},
                )

    async def test_socket_events_recheck_role_and_isolate_to_org_room(self):
        emit = AsyncMock()
        save_session = AsyncMock()
        session = {"user_id": USER_ID, "org_id": ORG_ID, "role": "staff"}

        with (
            patch.object(realtime.sio, "get_session", AsyncMock(return_value=dict(session))),
            patch.object(realtime.sio, "save_session", save_session),
            patch.object(realtime.sio, "emit", emit),
            patch.object(
                realtime.supabase,
                "memberships_for_user",
                return_value=[{"org_id": ORG_ID, "role": "staff"}],
            ),
        ):
            await realtime.staff_report("sid-1", {"note": "Gate clear"})
            await realtime.staff_dispatch("sid-1", {"msg": "Move"})
            await realtime.incident_resolved("sid-1", {"id": "inc-1"})

        self.assertEqual(emit.await_args_list[0].args[0], "staff_report_broadcast")
        self.assertEqual(emit.await_args_list[0].kwargs["room"], f"org:{ORG_ID}")
        self.assertEqual(emit.await_args_list[1].args, ("authorization_error", {"event": "staff_dispatch"}))
        self.assertEqual(emit.await_args_list[2].args, ("authorization_error", {"event": "incident_resolved"}))


if __name__ == "__main__":
    unittest.main()
