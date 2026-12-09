from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from Backend.scripts import update_superadmin_profile as profile_update


USER_ID = "123e4567-e89b-42d3-a456-426614174000"


class FakeAdmin:
    def __init__(self) -> None:
        self.user = SimpleNamespace(
            id=USER_ID,
            email=profile_update.TARGET_EMAIL,
            email_confirmed_at=datetime.now(timezone.utc),
            user_metadata={
                "department": "Operations",
                "preferences": {"theme": "dark"},
                "first_name": "Old",
                "full_name": "Old Name",
            },
            app_metadata={
                "provider": "email",
                "role": "superadmin",
                "status": "active",
                "permissions": ["all"],
            },
        )
        self.users_by_page: dict[int, list[Any]] = {}
        self.default_users: list[Any] = [self.user]
        self.list_calls: list[tuple[int, int]] = []
        self.update_calls = 0
        self.get_calls = 0
        self.updated_uid: str | None = None
        self.updated_attributes: dict[str, Any] | None = None
        self.requested_uid: str | None = None
        self.verification_change: str | None = None

    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[Any]:
        self.list_calls.append((page or 1, per_page or 0))
        return self.users_by_page.get(page or 1, self.default_users)

    def update_user_by_id(self, uid: str, attributes: Any) -> Any:
        self.update_calls += 1
        self.updated_uid = uid
        self.updated_attributes = attributes
        self.user.user_metadata = dict(attributes["user_metadata"])
        return SimpleNamespace(user=self.user)

    def get_user_by_id(self, uid: str) -> Any:
        self.get_calls += 1
        self.requested_uid = uid
        user = SimpleNamespace(
            id=self.user.id,
            email=self.user.email,
            email_confirmed_at=self.user.email_confirmed_at,
            user_metadata=dict(self.user.user_metadata),
            app_metadata=dict(self.user.app_metadata),
        )
        if self.verification_change == "profile":
            user.user_metadata["full_name"] = "Incorrect Name"
        elif self.verification_change == "email":
            user.email = "different@example.test"
        return SimpleNamespace(user=user)


class UpdateSuperadminProfileTests(unittest.TestCase):
    def test_configuration_requires_project_url_and_service_role_key(self) -> None:
        with self.assertRaisesRegex(
            profile_update.ProfileUpdateError,
            "SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY",
        ):
            profile_update.load_configuration(Path("unused"), {})

    def test_configuration_matches_frontend_project_without_redirect_url(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            project_root = Path(temporary_directory)
            dashboard = project_root / "Frontend" / "Dashboard"
            dashboard.mkdir(parents=True)
            (dashboard / "supabase-config.js").write_text(
                'window.HOPE_SUPABASE_CONFIG = { url: "https://example.supabase.co", publishableKey: "public" };',
                encoding="utf-8",
            )
            service_role_key = "mock-service-key"

            config = profile_update.load_configuration(
                project_root,
                {
                    "SUPABASE_URL": "https://example.supabase.co/",
                    "SUPABASE_SERVICE_ROLE_KEY": service_role_key,
                },
            )

        self.assertEqual(config.url, "https://example.supabase.co")
        self.assertNotIn(service_role_key, repr(config))

    def test_missing_user_stops_without_update(self) -> None:
        admin = FakeAdmin()
        admin.default_users = []

        with self.assertRaisesRegex(profile_update.MissingUserError, "No existing"):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.update_calls, 0)
        self.assertEqual(admin.get_calls, 0)

    def test_duplicate_matches_stop_without_update(self) -> None:
        admin = FakeAdmin()
        admin.default_users = [
            admin.user,
            SimpleNamespace(email=profile_update.TARGET_EMAIL.upper()),
        ]

        with self.assertRaisesRegex(profile_update.DuplicateUserError, "More than one"):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.update_calls, 0)
        self.assertEqual(admin.get_calls, 0)

    def test_duplicate_match_on_later_page_stops_without_update(self) -> None:
        admin = FakeAdmin()
        admin.default_users = [
            SimpleNamespace(email=f"user-{index}@example.test")
            for index in range(profile_update.PAGE_SIZE - 1)
        ] + [admin.user]
        admin.users_by_page = {
            1: admin.default_users,
            2: [admin.user],
        }

        with self.assertRaises(profile_update.DuplicateUserError):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(
            admin.list_calls,
            [(1, profile_update.PAGE_SIZE), (2, profile_update.PAGE_SIZE)],
        )
        self.assertEqual(admin.update_calls, 0)

    def test_role_mismatch_stops_without_promoting_account(self) -> None:
        admin = FakeAdmin()
        admin.user.app_metadata["role"] = "admin"

        with self.assertRaisesRegex(profile_update.RoleMismatchError, "role is admin"):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.update_calls, 0)
        self.assertEqual(admin.get_calls, 0)

    def test_inactive_status_stops_without_changing_permissions(self) -> None:
        admin = FakeAdmin()
        admin.user.app_metadata["status"] = "pending"

        with self.assertRaisesRegex(profile_update.RoleMismatchError, "status is pending"):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.update_calls, 0)

    def test_update_preserves_existing_user_metadata_and_sends_no_other_fields(self) -> None:
        admin = FakeAdmin()
        original_app_metadata = dict(admin.user.app_metadata)
        original_confirmed_at = admin.user.email_confirmed_at

        profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.updated_uid, USER_ID)
        self.assertEqual(
            admin.updated_attributes,
            {
                "user_metadata": {
                    "department": "Operations",
                    "preferences": {"theme": "dark"},
                    **profile_update.PROFILE_METADATA,
                }
            },
        )
        self.assertEqual(admin.user.app_metadata, original_app_metadata)
        self.assertEqual(admin.user.email_confirmed_at, original_confirmed_at)

    def test_successful_readback_verifies_identity_and_profile_metadata(self) -> None:
        admin = FakeAdmin()

        profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.get_calls, 1)
        self.assertEqual(admin.requested_uid, USER_ID)
        self.assertEqual(
            {key: admin.user.user_metadata[key] for key in profile_update.PROFILE_METADATA},
            profile_update.PROFILE_METADATA,
        )

    def test_failed_profile_readback_is_reported(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "profile"

        with self.assertRaisesRegex(profile_update.ProfileUpdateError, "read-back"):
            profile_update.update_existing_superadmin_profile(admin)

        self.assertEqual(admin.update_calls, 1)
        self.assertEqual(admin.get_calls, 1)

    def test_changed_email_fails_readback_verification(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = "email"

        with self.assertRaisesRegex(profile_update.ProfileUpdateError, "read-back"):
            profile_update.update_existing_superadmin_profile(admin)


if __name__ == "__main__":
    unittest.main()
