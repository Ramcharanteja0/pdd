import os
import unittest
from unittest.mock import patch

from backend.app.config import Settings


class ProductionConfigTests(unittest.TestCase):
    def test_unknown_environment_fails_closed(self):
        settings = Settings()
        settings.environment = "prod"

        with self.assertRaisesRegex(RuntimeError, "APP_ENV must be"):
            settings.validate_startup()

    def test_staging_uses_production_guards(self):
        settings = Settings()
        settings.environment = "staging"
        settings.supabase_url = "https://project.supabase.co"
        settings.supabase_anon_key = "publishable-key"
        settings.supabase_service_role_key = "server-only-key"
        settings.cors_origins = ["*"]
        settings.enable_simulation = False

        with self.assertRaisesRegex(RuntimeError, "CORS_ORIGINS"):
            settings.validate_startup()

    def test_production_requires_server_only_service_role_key(self):
        settings = Settings()
        settings.environment = "production"
        settings.supabase_url = "https://project.supabase.co"
        settings.supabase_anon_key = "publishable-key"
        settings.supabase_service_role_key = ""
        settings.cors_origins = ["https://app.example.com"]
        settings.enable_simulation = False

        with self.assertRaisesRegex(RuntimeError, "SUPABASE_SERVICE_ROLE_KEY"):
            settings.validate_startup()

    def test_simulation_defaults_off_outside_development(self):
        with patch.dict(os.environ, {"APP_ENV": "staging"}):
            os.environ.pop("ENABLE_SIMULATION", None)
            settings = Settings()

        self.assertFalse(settings.enable_simulation)


if __name__ == "__main__":
    unittest.main()
