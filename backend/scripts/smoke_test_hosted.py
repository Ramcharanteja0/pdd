"""Post-deploy smoke tests for hosted CrowdIQ backend and web URLs.

Required environment variables (never hard-coded):
  SMOKE_API_URL       Base URL of the hosted FastAPI backend
  SMOKE_WEB_URL       Base URL of the hosted Vite/Vercel web app

Optional environment variables:
  SMOKE_BEARER_TOKEN  Supabase Auth JWT for authenticated /api/auth/me check
  SMOKE_ORG_ID        Organization UUID paired with SMOKE_BEARER_TOKEN
"""
from __future__ import annotations

import os
import sys
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class SmokeConfig:
    api_url: str
    web_url: str
    bearer_token: str = ""
    org_id: str = ""


def load_smoke_config() -> SmokeConfig:
    api_url = os.getenv("SMOKE_API_URL", "").strip().rstrip("/")
    web_url = os.getenv("SMOKE_WEB_URL", "").strip().rstrip("/")
    missing = [
        name
        for name, val in (("SMOKE_API_URL", api_url), ("SMOKE_WEB_URL", web_url))
        if not val
    ]
    if missing:
        raise RuntimeError(f"Missing required environment variable(s): {', '.join(missing)}")
    return SmokeConfig(
        api_url=api_url,
        web_url=web_url,
        bearer_token=os.getenv("SMOKE_BEARER_TOKEN", "").strip(),
        org_id=os.getenv("SMOKE_ORG_ID", "").strip(),
    )


def run_hosted_smoke(cfg: SmokeConfig, client: httpx.Client | None = None) -> list[str]:
    owns_client = client is None
    http = client or httpx.Client(timeout=15.0, follow_redirects=True)
    results: list[str] = []

    try:
        health_resp = http.get(f"{cfg.api_url}/api/health")
        assert health_resp.status_code == 200, f"/api/health returned {health_resp.status_code}"
        health_body = health_resp.json()
        assert health_body.get("status") == "ok", f"Unexpected health status: {health_body.get('status')}"
        assert health_body.get("simulation_enabled") is False, "Simulation must be disabled in hosted env"
        results.append("PASS api_health_ok")

        unauth_resp = http.get(f"{cfg.api_url}/api/postgrest/quotes")
        assert unauth_resp.status_code == 401, f"Expected 401 unauthenticated, got {unauth_resp.status_code}"
        results.append("PASS api_fail_closed_401")

        cors_resp = http.options(
            f"{cfg.api_url}/api/health",
            headers={
                "Origin": cfg.web_url,
                "Access-Control-Request-Method": "GET",
            },
        )
        allow_origin = cors_resp.headers.get("access-control-allow-origin", "")
        assert allow_origin == cfg.web_url, f"CORS origin mismatch: {allow_origin!r}"
        results.append("PASS api_cors_locked_to_web")

        web_resp = http.get(f"{cfg.web_url}/")
        assert web_resp.status_code == 200, f"Web root returned {web_resp.status_code}"
        assert "<html" in web_resp.text.lower(), "Web root did not return HTML"
        results.append("PASS web_root_200")

        if cfg.bearer_token:
            headers = {"Authorization": f"Bearer {cfg.bearer_token}"}
            if cfg.org_id:
                headers["X-Organization-Id"] = cfg.org_id
            me_resp = http.get(f"{cfg.api_url}/api/auth/me", headers=headers)
            assert me_resp.status_code == 200, f"/api/auth/me returned {me_resp.status_code}"
            results.append("PASS api_auth_me_200")
    finally:
        if owns_client:
            http.close()

    return results


def main() -> int:
    try:
        cfg = load_smoke_config()
        results = run_hosted_smoke(cfg)
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    for line in results:
        print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
