"""API-level two-organization isolation check for staging.

Required environment variables (never hard-coded):
  STAGING_API_URL     Base URL of the FastAPI backend (e.g. http://localhost:4000)
  ORG_A_BEARER_TOKEN  Supabase Auth JWT for a member of Org A
  ORG_A_ID            UUID of Org A
  ORG_B_BEARER_TOKEN  Supabase Auth JWT for a member of Org B
  ORG_B_ID            UUID of Org B

Optional:
  TEST_TABLE          Org-scoped table to test (default: quotes)
"""
from __future__ import annotations

import os
import sys
import uuid
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class StagingConfig:
    api_url: str
    org_a_token: str
    org_a_id: str
    org_b_token: str
    org_b_id: str
    table: str = "quotes"


def load_config_from_env() -> StagingConfig:
    required = {
        "STAGING_API_URL": os.getenv("STAGING_API_URL", "").strip().rstrip("/"),
        "ORG_A_BEARER_TOKEN": os.getenv("ORG_A_BEARER_TOKEN", "").strip(),
        "ORG_A_ID": os.getenv("ORG_A_ID", "").strip(),
        "ORG_B_BEARER_TOKEN": os.getenv("ORG_B_BEARER_TOKEN", "").strip(),
        "ORG_B_ID": os.getenv("ORG_B_ID", "").strip(),
    }
    missing = [name for name, value in required.items() if not value]
    if missing:
        raise RuntimeError(f"Missing required environment variable(s): {', '.join(missing)}")
    if required["ORG_A_ID"] == required["ORG_B_ID"]:
        raise RuntimeError("ORG_A_ID and ORG_B_ID must be different organizations.")
    return StagingConfig(
        api_url=required["STAGING_API_URL"],
        org_a_token=required["ORG_A_BEARER_TOKEN"],
        org_a_id=required["ORG_A_ID"],
        org_b_token=required["ORG_B_BEARER_TOKEN"],
        org_b_id=required["ORG_B_ID"],
        table=os.getenv("TEST_TABLE", "quotes").strip() or "quotes",
    )


def _headers(token: str, org_id: str | None = None, *, prefer: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if org_id:
        headers["X-Organization-Id"] = org_id
    if prefer:
        headers["Prefer"] = prefer
    return headers


def run_isolation_checks(cfg: StagingConfig, client: httpx.Client | None = None) -> list[str]:
    owns_client = client is None
    http = client or httpx.Client(base_url=cfg.api_url, timeout=15.0)
    probe_id = f"ISO-TEST-{uuid.uuid4().hex[:12]}"
    results: list[str] = []

    try:
        # 1. Unauthenticated access must fail closed with 401.
        r = http.get(f"/api/postgrest/{cfg.table}")
        assert r.status_code == 401, f"Expected 401 without token, got {r.status_code}"
        results.append("PASS unauthenticated_rejected_401")

        # 2. Org A creates a probe record.
        r = http.post(
            f"/api/postgrest/{cfg.table}",
            headers=_headers(
                cfg.org_a_token,
                cfg.org_a_id,
                prefer="return=representation",
            ),
            json={
                "id": probe_id,
                "client_name": "Isolation Probe",
                "event_name": "Two-Org Isolation Check",
            },
        )
        assert r.status_code in (200, 201), f"Org A insert failed: {r.status_code}"
        created = r.json()
        created_row = created[0] if isinstance(created, list) else created
        assert created_row.get("org_id") == cfg.org_a_id, "Inserted row org_id mismatch"
        results.append("PASS org_a_insert_scoped")

        # 3. Org A can read back its own probe record.
        r = http.get(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(cfg.org_a_token, cfg.org_a_id),
        )
        assert r.status_code == 200 and len(r.json()) == 1, f"Org A read failed: {r.status_code}"
        results.append("PASS org_a_read_own")

        # 4. Org B must not see Org A's record.
        r = http.get(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(cfg.org_b_token, cfg.org_b_id),
        )
        assert r.status_code == 200 and r.json() == [], f"Cross-org read leaked rows: {r.status_code}"
        results.append("PASS org_b_cannot_read_org_a")

        # 5. Org B forging X-Organization-Id=ORG_A_ID must receive 403.
        r = http.get(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(cfg.org_b_token, cfg.org_a_id),
        )
        assert r.status_code == 403, f"Expected 403 for forged org header, got {r.status_code}"
        results.append("PASS forged_org_header_rejected_403")

        # 6. Cross-org bypass attempts via or=, select embed, and client org_id filter must fail with 400.
        for label, query in (
            ("or_filter_rejected_400", f"or=(org_id.eq.{cfg.org_a_id})"),
            ("select_embed_rejected_400", "select=*,organizations(*)"),
            ("client_org_filter_rejected_400", f"org_id=eq.{cfg.org_a_id}"),
        ):
            r = http.get(
                f"/api/postgrest/{cfg.table}?{query}",
                headers=_headers(cfg.org_b_token, cfg.org_b_id),
            )
            assert r.status_code == 400, f"{label}: expected 400, got {r.status_code}"
            results.append(f"PASS {label}")

        # 7. Org B cannot patch or delete Org A's probe record.
        r = http.patch(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(
                cfg.org_b_token,
                cfg.org_b_id,
                prefer="return=representation",
            ),
            json={"event_name": "Tampered"},
        )
        assert r.status_code == 200 and r.json() == [], f"Cross-org patch affected rows: {r.status_code}"

        r = http.delete(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(
                cfg.org_b_token,
                cfg.org_b_id,
                prefer="return=representation",
            ),
        )
        assert r.status_code == 200 and r.json() == [], f"Cross-org delete affected rows: {r.status_code}"
        results.append("PASS org_b_cannot_mutate_org_a")

        # 8. Verify Org A's probe record is intact.
        r = http.get(
            f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
            headers=_headers(cfg.org_a_token, cfg.org_a_id),
        )
        assert r.status_code == 200 and len(r.json()) == 1
        assert r.json()[0].get("event_name") == "Two-Org Isolation Check"
        results.append("PASS org_a_record_intact")
    finally:
        try:
            http.delete(
                f"/api/postgrest/{cfg.table}?id=eq.{probe_id}",
                headers=_headers(cfg.org_a_token, cfg.org_a_id),
            )
        except Exception:
            pass
        if owns_client:
            http.close()

    return results


def main() -> int:
    try:
        cfg = load_config_from_env()
        results = run_isolation_checks(cfg)
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    for line in results:
        print(line)
    print(f"ALL {len(results)} STAGING TWO-ORG ISOLATION CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
