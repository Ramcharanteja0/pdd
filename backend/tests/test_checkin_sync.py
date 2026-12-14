import asyncio
import json
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

from backend.app.routers import get_checkin_sync, post_checkin_sync


def request_with_json(body):
    payload = json.dumps(body).encode()
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": payload, "more_body": False}

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/checkin/sync",
        "headers": [],
        "query_string": b"",
        "server": ("testserver", 80),
        "client": ("testclient", 50000),
        "scheme": "http",
        "http_version": "1.1",
    }
    return Request(scope, receive)


class CheckinSyncTests(unittest.TestCase):
    @patch("backend.app.routers.supabase.select")
    def test_get_returns_persisted_checkins_in_client_shape(self, select):
        select.return_value = [{
            "attendee_id": "ATT-1001",
            "checked_in": True,
            "check_in_time": "2026-10-12T10:14:00Z",
            "gate": "Main Gate 1",
        }]

        result = get_checkin_sync({})

        self.assertEqual(result["count"], 1)
        self.assertEqual(
            result["checkins"]["ATT-1001"],
            {
                "checkedIn": True,
                "checkInTime": "2026-10-12T10:14:00Z",
                "gate": "Main Gate 1",
            },
        )

    @patch("backend.app.routers.supabase.upsert")
    def test_post_persists_valid_checkin(self, upsert):
        upsert.return_value = [{"attendee_id": "ATT-1001"}]

        result = asyncio.run(
            post_checkin_sync(
                request_with_json({"id": "ATT-1001", "checkedIn": True}),
                {},
            )
        )

        self.assertTrue(result["ok"])
        payload = upsert.call_args.args[1]
        self.assertEqual(payload["attendee_id"], "ATT-1001")
        self.assertTrue(payload["checked_in"])
        self.assertEqual(upsert.call_args.kwargs["on_conflict"], "attendee_id")

    def test_post_rejects_non_boolean_checked_in(self):
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(
                post_checkin_sync(
                    request_with_json({"id": "ATT-1001", "checkedIn": "false"}),
                    {},
                )
            )

        self.assertEqual(raised.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
