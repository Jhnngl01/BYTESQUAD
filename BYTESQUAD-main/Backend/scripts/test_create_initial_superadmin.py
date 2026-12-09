from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx

from Backend.scripts import create_initial_superadmin as provisioning


USER_ID = "123e4567-e89b-42d3-a456-426614174000"
AUTH_REDIRECT_URL = "https://hope.example/Frontend/Login/index.html?update-password=1"


class FakeAdmin:
    def __init__(self) -> None:
        self.user = SimpleNamespace(
            id=USER_ID,
            email=provisioning.TARGET_EMAIL,
            invited_at=datetime.now(timezone.utc),
            user_metadata={},
            app_metadata={"provider": "email"},
        )
        self.existing_users: list[SimpleNamespace] = []
        self.users_by_page: dict[int, list[Any]] = {}
        self.invite_error: Exception | None = None
        self.verification_change: str | None = None
        self.list_calls: list[tuple[int, int]] = []
        self.invite_options: dict[str, object] | None = None
        self.invited_email: str | None = None
        self.updated_attributes: dict[str, object] | None = None
        self.updated_uid: str | None = None
        self.requested_uid: str | None = None
        self.invite_calls = 0
        self.update_calls = 0
        self.get_calls = 0

    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[Any]:
        self.list_calls.append((page, per_page))
        return self.users_by_page.get(page or 1, self.existing_users)

    def invite_user_by_email(
        self,
        email: str,
        options: Any = None,
    ) -> Any:
        self.invite_calls += 1
        self.invited_email = email
        self.invite_options = options
        if self.invite_error is not None:
            raise self.invite_error
        self.user.user_metadata = dict((options or {}).get("data", {}))
        if self.verification_change == "invite_profile":
            self.user.user_metadata["full_name"] = "Incorrect Name"
        return SimpleNamespace(user=self.user)

    def update_user_by_id(self, uid: str, attributes: Any) -> Any:
        self.update_calls += 1
        self.updated_uid = uid
        self.updated_attributes = attributes
        self.user.app_metadata = {
            **self.user.app_metadata,
            **attributes["app_metadata"],
        }
        return SimpleNamespace(user=self.user)

    def get_user_by_id(self, uid: str) -> Any:
        self.get_calls += 1
        self.requested_uid = uid
        user = SimpleNamespace(
            id=self.user.id,
            email=self.user.email,
            invited_at=self.user.invited_at,
            user_metadata=dict(self.user.user_metadata),
            app_metadata=dict(self.user.app_metadata),
        )
        if self.verification_change == "readback_profile":
            user.user_metadata["full_name"] = "Incorrect Name"
        elif self.verification_change == "role":
            user.app_metadata["role"] = "admin"
        elif self.verification_change == "email":
            user.email = "different@example.test"
        return SimpleNamespace(user=user)

class CreateInitialSuperadminTests(unittest.TestCase):
    def test_configuration_requires_project_url_and_service_role_key(self) -> None:
        with self.assertRaisesRegex(
            provisioning.ProvisioningError,
            "SUPABASE_URL, SUPABASE_AUTH_REDIRECT_URL, SUPABASE_SERVICE_ROLE_KEY",
        ):
            provisioning.load_configuration(Path("unused"), {})

    def test_configuration_matches_frontend_project_without_exposing_key(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            project_root = Path(temporary_directory)
            dashboard = project_root / "Frontend" / "Dashboard"
            dashboard.mkdir(parents=True)
            (dashboard / "supabase-config.js").write_text(
                'window.HOPE_SUPABASE_CONFIG = { url: "https://example.supabase.co", publishableKey: "public" };',
                encoding="utf-8",
            )
            service_role_key = "mock-service-key"

            config = provisioning.load_configuration(
                project_root,
                {
                    "SUPABASE_URL": "https://example.supabase.co/",
                    "SUPABASE_SERVICE_ROLE_KEY": service_role_key,
                    "SUPABASE_AUTH_REDIRECT_URL": AUTH_REDIRECT_URL,
                },
            )

        self.assertEqual(config.url, "https://example.supabase.co")
        self.assertEqual(config.auth_redirect_url, AUTH_REDIRECT_URL)
        self.assertNotIn(service_role_key, repr(config))

    def test_configuration_rejects_redirect_without_password_setup_route(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            project_root = Path(temporary_directory)
            dashboard = project_root / "Frontend" / "Dashboard"
            dashboard.mkdir(parents=True)
            (dashboard / "supabase-config.js").write_text(
                'window.HOPE_SUPABASE_CONFIG = { url: "https://example.supabase.co" };',
                encoding="utf-8",
            )
            with self.assertRaisesRegex(provisioning.ProvisioningError, "update-password=1"):
                provisioning.load_configuration(
                    project_root,
                    {
                        "SUPABASE_URL": "https://example.supabase.co",
                        "SUPABASE_SERVICE_ROLE_KEY": "test-key",
                        "SUPABASE_AUTH_REDIRECT_URL": "https://hope.example/Frontend/Login/index.html",
                    },
                )

    def test_invites_exact_profile_and_assigns_trusted_role(self) -> None:
        admin = FakeAdmin()

        provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(admin.invite_calls, 1)
        self.assertEqual(admin.list_calls, [(1, provisioning.PAGE_SIZE)])
        self.assertEqual(admin.invited_email, provisioning.TARGET_EMAIL)
        self.assertEqual(admin.updated_uid, USER_ID)
        self.assertEqual(admin.requested_uid, USER_ID)
        self.assertEqual(
            admin.invite_options,
            {
                "data": provisioning.PROFILE_METADATA,
                "redirect_to": AUTH_REDIRECT_URL,
            },
        )
        self.assertEqual(
            admin.updated_attributes,
            {
                "app_metadata": {
                    "provider": "email",
                    **provisioning.TRUSTED_APP_METADATA,
                }
            },
        )
        self.assertEqual(admin.get_calls, 1)

    def test_existing_email_stops_before_invite_or_role_update(self) -> None:
        admin = FakeAdmin()
        admin.existing_users = [
            SimpleNamespace(email=provisioning.TARGET_EMAIL.upper())
        ]

        with self.assertRaisesRegex(provisioning.ExistingAccountError, "already belongs"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(admin.invite_calls, 0)
        self.assertEqual(admin.update_calls, 0)

    def test_existing_email_is_checked_across_auth_user_pages(self) -> None:
        admin = FakeAdmin()
        admin.users_by_page = {
            1: [
                SimpleNamespace(email=f"user-{index}@example.test")
                for index in range(provisioning.PAGE_SIZE)
            ],
            2: [SimpleNamespace(email=provisioning.TARGET_EMAIL)],
        }

        with self.assertRaises(provisioning.ExistingAccountError):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(
            admin.list_calls,
            [(1, provisioning.PAGE_SIZE), (2, provisioning.PAGE_SIZE)],
        )
        self.assertEqual(admin.invite_calls, 0)
        self.assertEqual(admin.update_calls, 0)

    def test_failed_invitation_does_not_assign_a_role(self) -> None:
        admin = FakeAdmin()
        admin.invite_error = httpx.ConnectError("mock connection failure")

        with self.assertRaisesRegex(provisioning.ProvisioningError, "invitation"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(admin.update_calls, 0)

    def test_invite_profile_metadata_mismatch_stops_before_role_assignment(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "invite_profile"

        with self.assertRaisesRegex(provisioning.ProvisioningError, "profile metadata"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(admin.update_calls, 0)

    def test_profile_metadata_mismatch_fails_final_verification(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "readback_profile"

        with self.assertRaisesRegex(provisioning.ProvisioningError, "read-back"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

        self.assertEqual(admin.update_calls, 1)

    def test_trusted_role_mismatch_fails_final_verification(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "role"

        with self.assertRaisesRegex(provisioning.ProvisioningError, "read-back"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)

    def test_email_mismatch_fails_final_verification(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "email"

        with self.assertRaisesRegex(provisioning.ProvisioningError, "read-back"):
            provisioning.provision_new_superadmin(admin, AUTH_REDIRECT_URL)


if __name__ == "__main__":
    unittest.main()
