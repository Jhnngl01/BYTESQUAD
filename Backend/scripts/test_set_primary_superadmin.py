from __future__ import annotations

import unittest
from types import SimpleNamespace
from typing import Any

from Backend.scripts import set_primary_superadmin as owner_setup


USER_ID = "123e4567-e89b-42d3-a456-426614174000"


class FakeAdmin:
    def __init__(self) -> None:
        self.user = SimpleNamespace(
            id=USER_ID,
            email=owner_setup.TARGET_EMAIL,
            app_metadata={
                "provider": "email",
                "role": "superadmin",
                "status": "active",
                "permissions": ["all"],
            },
        )
        self.users: list[Any] = [self.user]
        self.users_by_page: dict[int, list[Any]] = {}
        self.list_calls: list[tuple[int, int]] = []
        self.update_calls = 0
        self.get_calls = 0
        self.updated_uid: str | None = None
        self.requested_uid: str | None = None
        self.updated_attributes: dict[str, Any] | None = None
        self.verification_change = False

    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[Any]:
        current_page = page or 1
        self.list_calls.append((current_page, per_page or 0))
        return self.users_by_page.get(current_page, self.users)

    def update_user_by_id(self, _uid: str, attributes: Any) -> Any:
        self.update_calls += 1
        self.updated_uid = _uid
        self.updated_attributes = attributes
        self.user.app_metadata = dict(attributes["app_metadata"])
        return SimpleNamespace(user=self.user)

    def get_user_by_id(self, _uid: str) -> Any:
        self.get_calls += 1
        self.requested_uid = _uid
        metadata = dict(self.user.app_metadata)
        if self.verification_change:
            metadata[owner_setup.OWNER_METADATA_KEY] = False
        return SimpleNamespace(
            user=SimpleNamespace(
                id=self.user.id,
                email=self.user.email,
                app_metadata=metadata,
            )
        )


class SetPrimarySuperAdminTests(unittest.TestCase):
    def test_sets_only_trusted_owner_marker_and_preserves_existing_app_metadata(self) -> None:
        admin = FakeAdmin()
        original_metadata = dict(admin.user.app_metadata)

        owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 1)
        self.assertEqual(admin.get_calls, 1)
        self.assertEqual(admin.updated_uid, USER_ID)
        self.assertEqual(admin.requested_uid, USER_ID)
        self.assertEqual(admin.updated_attributes, {
            "app_metadata": {
                **original_metadata,
                owner_setup.OWNER_METADATA_KEY: True,
            }
        })
        self.assertEqual(admin.user.app_metadata["role"], "superadmin")
        self.assertEqual(admin.user.app_metadata["status"], "active")

    def test_missing_target_stops_without_update(self) -> None:
        admin = FakeAdmin()
        admin.users = []

        with self.assertRaisesRegex(owner_setup.PrimaryOwnerError, "No existing Auth user"):
            owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 0)
        self.assertEqual(admin.get_calls, 0)

    def test_duplicate_target_matches_stop_without_update(self) -> None:
        admin = FakeAdmin()
        admin.users = [
            admin.user,
            SimpleNamespace(email=owner_setup.TARGET_EMAIL.upper(), app_metadata={}),
        ]

        with self.assertRaisesRegex(owner_setup.PrimaryOwnerError, "Multiple Auth users"):
            owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 0)

    def test_different_existing_owner_stops_without_update(self) -> None:
        admin = FakeAdmin()
        admin.users = [
            admin.user,
            SimpleNamespace(
                id="another-id",
                email="another@example.test",
                app_metadata={owner_setup.OWNER_METADATA_KEY: True},
            ),
        ]

        with self.assertRaisesRegex(owner_setup.PrimaryOwnerError, "different Primary Super Admin"):
            owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 0)

    def test_non_superadmin_or_inactive_target_is_not_promoted(self) -> None:
        admin = FakeAdmin()
        admin.user.app_metadata["role"] = "admin"

        with self.assertRaisesRegex(owner_setup.PrimaryOwnerError, "already be an active Super Admin"):
            owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 0)

    def test_existing_owner_marker_is_idempotent_and_verified(self) -> None:
        admin = FakeAdmin()
        admin.user.app_metadata[owner_setup.OWNER_METADATA_KEY] = True

        owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 0)
        self.assertEqual(admin.get_calls, 1)

    def test_failed_readback_is_reported(self) -> None:
        admin = FakeAdmin()
        admin.verification_change = True

        with self.assertRaisesRegex(owner_setup.PrimaryOwnerError, "read-back"):
            owner_setup.set_primary_superadmin(admin)

        self.assertEqual(admin.update_calls, 1)
        self.assertEqual(admin.get_calls, 1)


if __name__ == "__main__":
    unittest.main()
