"""End-to-end feature smoke test across CrowdIQ endpoints with two test orgs.

Required environment variables (never hard-coded):
  STAGING_API_URL     Base URL of FastAPI backend (e.g. http://127.0.0.1:4000)
  ORG_A_BEARER_TOKEN  Supabase Auth JWT for Org A member
  ORG_A_ID            UUID of Org A
  ORG_B_BEARER_TOKEN  Supabase Auth JWT for Org B member
  ORG_B_ID            UUID of Org B
"""
from __future__ import annotations

import os
import sys
import uuid
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class FeatureSmokeConfig:
    api_url: str
    org_a_token: str
    org_a_id: str
    org_b_token: str
    org_b_id: str


def load_config() -> FeatureSmokeConfig:
    vals = {
        "STAGING_API_URL": os.getenv("STAGING_API_URL", "").strip().rstrip("/"),
        "ORG_A_BEARER_TOKEN": os.getenv("ORG_A_BEARER_TOKEN", "").strip(),
        "ORG_A_ID": os.getenv("ORG_A_ID", "").strip(),
        "ORG_B_BEARER_TOKEN": os.getenv("ORG_B_BEARER_TOKEN", "").strip(),
        "ORG_B_ID": os.getenv("ORG_B_ID", "").strip(),
    }
    missing = [k for k, v in vals.items() if not v or v == "<value>"]
    if missing:
        raise RuntimeError(f"Missing required environment variable(s): {', '.join(missing)}")
    if vals["ORG_A_ID"] == vals["ORG_B_ID"]:
        raise RuntimeError("ORG_A_ID and ORG_B_ID must be different.")
    return FeatureSmokeConfig(
        api_url=vals["STAGING_API_URL"],
        org_a_token=vals["ORG_A_BEARER_TOKEN"],
        org_a_id=vals["ORG_A_ID"],
        org_b_token=vals["ORG_B_BEARER_TOKEN"],
        org_b_id=vals["ORG_B_ID"],
    )


def _hdrs(token: str, org_id: str | None = None, *, prefer: str | None = None) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if org_id:
        headers["X-Organization-Id"] = org_id
    if prefer:
        headers["Prefer"] = prefer
    return headers


def run_all_features(cfg: FeatureSmokeConfig, client: httpx.Client | None = None) -> tuple[list[dict[str, str]], bool]:
    owns_client = client is None
    http = client or httpx.Client(base_url=cfg.api_url, timeout=20.0)
    rows: list[dict[str, str]] = []
    all_ok = True
    probe_quote_id = f"SMOKE-QT-{uuid.uuid4().hex[:10]}"

    def record(feature: str, endpoint: str, method: str, status_a: int, iso: str, ok: bool) -> None:
        nonlocal all_ok
        if not ok:
            all_ok = False
        rows.append({
            "feature": feature,
            "endpoint": endpoint,
            "method": method,
            "status": str(status_a),
            "isolation": iso,
            "result": "PASS" if ok else "FAIL",
        })

    try:
        # Public / Health / Auth / Org Switch
        r = http.get("/api/health")
        record("Health", "/api/health", "GET", r.status_code, "N/A", r.status_code == 200)

        r = http.get("/api/ai/status")
        record("AI Copilot Status", "/api/ai/status", "GET", r.status_code, "N/A", r.status_code == 200)

        r = http.get("/api/auth/me", headers=_hdrs(cfg.org_a_token, cfg.org_a_id))
        record("Auth / Sign in", "/api/auth/me", "GET", r.status_code, "N/A", r.status_code == 200)

        r = http.get("/api/orgs", headers=_hdrs(cfg.org_a_token))
        record("Org Switch", "/api/orgs", "GET", r.status_code, "N/A", r.status_code == 200)

        # Read-list endpoints
        list_checks = [
            ("Dashboard / Zones", "/api/postgrest/zones?select=*&order=id.asc"),
            ("Dashboard / Actions", "/api/postgrest/automated_actions?select=*&order=created_at.desc"),
            ("Quotation Catalog", "/api/postgrest/catalog_items?select=*&order=created_at.desc"),
            ("Social Buzz", "/api/postgrest/social_posts?select=*&order=created_at.desc"),
            ("Report Builder", "/api/postgrest/reports?select=*&order=created_at.desc"),
            ("Portfolio / Case Study", "/api/postgrest/portfolio_events?select=*&order=date.desc"),
            ("Media Gallery", "/api/postgrest/gallery_media?select=*&order=created_at.desc"),
            ("Task Board", "/api/postgrest/event_tasks?select=*&event_id=eq.current&order=created_at.desc"),
            ("Settings / Prefs", "/api/postgrest/user_preferences?select=*"),
            ("Settings / Event", "/api/postgrest/user_events?select=*"),
        ]
        for feature, path in list_checks:
            ra = http.get(path, headers=_hdrs(cfg.org_a_token, cfg.org_a_id))
            is_arr = ra.status_code == 200 and isinstance(ra.json(), list)
            record(feature, path.split("?")[0], "GET", ra.status_code, "org-scoped", is_arr)

        # Quotation CRUD + Two-Org Isolation
        rc = http.post(
            "/api/postgrest/quotes",
            headers=_hdrs(cfg.org_a_token, cfg.org_a_id, prefer="return=representation"),
            json={"id": probe_quote_id, "client_name": "Smoke Client", "event_name": "Smoke Event"},
        )
        record("Quotation Create", "/api/postgrest/quotes", "POST", rc.status_code, "org_a", rc.status_code in (200, 201))

        rl = http.get("/api/postgrest/quotes?select=*&order=created_at.desc", headers=_hdrs(cfg.org_a_token, cfg.org_a_id))
        rb = http.get(f"/api/postgrest/quotes?id=eq.{probe_quote_id}", headers=_hdrs(cfg.org_b_token, cfg.org_b_id))
        b_isolated = rb.status_code == 200 and rb.json() == []
        record("Quotation List + Isolation", "/api/postgrest/quotes", "GET", rl.status_code, "0 rows for Org B" if b_isolated else "LEAK", rl.status_code == 200 and isinstance(rl.json(), list) and b_isolated)

        ru = http.patch(
            f"/api/postgrest/quotes?id=eq.{probe_quote_id}",
            headers=_hdrs(cfg.org_a_token, cfg.org_a_id, prefer="return=representation"),
            json={"status": "Sent"},
        )
        record("Quotation Edit", "/api/postgrest/quotes", "PATCH", ru.status_code, "org_a", ru.status_code == 200)

        rd = http.delete(
            f"/api/postgrest/quotes?id=eq.{probe_quote_id}",
            headers=_hdrs(cfg.org_a_token, cfg.org_a_id),
        )
        record("Quotation Delete", "/api/postgrest/quotes", "DELETE", rd.status_code, "org_a", rd.status_code in (200, 204))

        # Account export
        re = http.get("/api/account/export", headers=_hdrs(cfg.org_a_token, cfg.org_a_id))
        record("Settings / Export", "/api/account/export", "GET", re.status_code, "org_a", re.status_code == 200)
    finally:
        try:
            http.delete(
                f"/api/postgrest/quotes?id=eq.{probe_quote_id}",
                headers=_hdrs(cfg.org_a_token, cfg.org_a_id),
            )
        except Exception:
            pass
        if owns_client:
            http.close()

    return rows, all_ok


def format_table(rows: list[dict[str, str]]) -> str:
    lines = [
        "| Feature | Endpoint | Method | HTTP | Isolation | Result |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        lines.append(
            f"| {r['feature']} | `{r['endpoint']}` | {r['method']} | {r['status']} | {r['isolation']} | {r['result']} |"
        )
    return "\n".join(lines)


def main() -> int:
    try:
        cfg = load_config()
        rows, ok = run_all_features(cfg)
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    print(format_table(rows))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
