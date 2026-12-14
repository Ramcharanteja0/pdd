import json
import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException

from backend.app import deps
from backend.app.config import settings

SUBJECT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
ISSUER = "https://project.supabase.co/auth/v1"


class SupabaseAuthVerificationTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        deps._jwks_cache = None
        deps._jwks_cache_expires_at = 0.0
        deps._jwks_cache_refreshed_at = None

    def tearDown(self):
        deps._jwks_cache = None
        deps._jwks_cache_expires_at = 0.0
        deps._jwks_cache_refreshed_at = None

    @staticmethod
    def claims(**overrides):
        claims = {
            "sub": SUBJECT,
            "email": "organizer@example.com",
            "aud": "authenticated",
            "iss": ISSUER,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        }
        claims.update(overrides)
        return claims

    async def test_hs256_token_is_verified_locally(self):
        token = jwt.encode(self.claims(), "local-test-secret", algorithm="HS256")
        with (
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_jwt_issuer", ISSUER),
            patch.object(settings, "supabase_jwt_audience", "authenticated"),
            patch.object(settings, "supabase_jwt_secret", "local-test-secret"),
        ):
            user = await deps.verify_supabase_access_token(token)

        self.assertEqual(user["id"], SUBJECT)
        self.assertEqual(user["email"], "organizer@example.com")

    async def test_jwks_token_is_verified_and_keys_are_cached(self):
        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        public_jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private_key.public_key()))
        public_jwk.update({"kid": "test-key", "alg": "RS256", "use": "sig"})
        token = jwt.encode(
            self.claims(),
            private_key,
            algorithm="RS256",
            headers={"kid": "test-key"},
        )

        with (
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_jwt_issuer", ISSUER),
            patch.object(settings, "supabase_jwt_audience", "authenticated"),
            patch.object(settings, "supabase_jwt_secret", ""),
            patch.object(deps, "_fetch_jwks", new_callable=AsyncMock, return_value={"keys": [public_jwk]}) as fetch_jwks,
        ):
            first = await deps.verify_supabase_access_token(token)
            second = await deps.verify_supabase_access_token(token)

        self.assertEqual(first["id"], SUBJECT)
        self.assertEqual(second["id"], SUBJECT)
        fetch_jwks.assert_awaited_once()

    async def test_invalid_claims_are_rejected(self):
        invalid_claims = [
            self.claims(iss="https://wrong.example/auth/v1"),
            self.claims(aud="other"),
            self.claims(exp=int(time.time()) - 1),
        ]
        with (
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_jwt_issuer", ISSUER),
            patch.object(settings, "supabase_jwt_audience", "authenticated"),
            patch.object(settings, "supabase_jwt_secret", "local-test-secret"),
        ):
            for claims in invalid_claims:
                token = jwt.encode(claims, "local-test-secret", algorithm="HS256")
                with self.subTest(claims=claims), self.assertRaises(HTTPException) as raised:
                    await deps.verify_supabase_access_token(token)
                self.assertEqual(raised.exception.status_code, 401)

    async def test_invalid_signature_is_rejected(self):
        token = jwt.encode(self.claims(), "local-test-secret", algorithm="HS256")
        header, payload, _ = token.split(".")
        tampered_token = f"{header}.{payload}.invalid-signature"

        with (
            patch.object(settings, "supabase_url", "https://project.supabase.co"),
            patch.object(settings, "supabase_jwt_issuer", ISSUER),
            patch.object(settings, "supabase_jwt_audience", "authenticated"),
            patch.object(settings, "supabase_jwt_secret", "local-test-secret"),
            self.assertRaises(HTTPException) as raised,
        ):
            await deps.verify_supabase_access_token(tampered_token)

        self.assertEqual(raised.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
