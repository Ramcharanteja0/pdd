import os
import unittest
from unittest.mock import Mock, patch

from backend.scripts.test_staging_two_org_isolation import (
    StagingConfig,
    load_config_from_env,
    run_isolation_checks,
)


class StagingIsolationScriptTests(unittest.TestCase):
    def test_load_config_fails_closed_when_env_missing(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "Missing required environment variable"):
                load_config_from_env()

    def test_load_config_rejects_identical_org_ids(self):
        env = {
            "STAGING_API_URL": "https://api.example.com",
            "ORG_A_BEARER_TOKEN": "token-a",
            "ORG_A_ID": "11111111-1111-4111-8111-111111111111",
            "ORG_B_BEARER_TOKEN": "token-b",
            "ORG_B_ID": "11111111-1111-4111-8111-111111111111",
        }
        with patch.dict(os.environ, env, clear=True):
            with self.assertRaisesRegex(RuntimeError, "must be different"):
                load_config_from_env()

    def test_run_isolation_checks_verifies_all_assertions_and_cleans_up(self):
        cfg = StagingConfig(
            api_url="https://api.example.com",
            org_a_token="token-a",
            org_a_id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            org_b_token="token-b",
            org_b_id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        )
        probe_row = {
            "id": "ISO-TEST-1",
            "org_id": cfg.org_a_id,
            "event_name": "Two-Org Isolation Check",
        }

        def resp(status_code, payload=None):
            m = Mock(status_code=status_code)
            m.json.return_value = payload
            return m

        client = Mock()
        client.get.side_effect = [
            resp(401),               # unauth
            resp(200, [probe_row]),  # org A read own
            resp(200, []),           # org B cross-org read
            resp(403),               # org B forged header
            resp(400),               # or=
            resp(400),               # select embed
            resp(400),               # client org_id=
            resp(200, [probe_row]),  # org A record intact
        ]
        client.post.return_value = resp(201, [probe_row])
        client.patch.return_value = resp(200, [])
        client.delete.side_effect = [
            resp(200, []),   # org B cross-org delete
            resp(200, []),   # org A cleanup delete
        ]

        results = run_isolation_checks(cfg, client=client)

        self.assertEqual(len(results), 10)
        self.assertTrue(all(item.startswith("PASS ") for item in results))
        self.assertEqual(client.delete.call_count, 2)


if __name__ == "__main__":
    unittest.main()
