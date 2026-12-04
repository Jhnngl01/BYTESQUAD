#!/usr/bin/env python3
"""Mark the reviewed existing Hope ERP account as the Primary Super Admin."""

from __future__ import annotations

import sys
from typing import Any, Callable, Protocol, TypeVar

import httpx
from supabase import create_client
from supabase_auth.errors import AuthError

if __package__:
    from . import update_superadmin_profile as profile_update
else:
    import update_superadmin_profile as profile_update


TARGET_EMAIL = profile_update.TARGET_EMAIL
OWNER_METADATA_KEY = "hope_erp_owner"
PAGE_SIZE = profile_update.PAGE_SIZE

T = TypeVar("T")


class AuthAdmin(Protocol):
    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[Any]: ...

    def update_user_by_id(self, uid: str, attributes: Any) -> Any: ...

    def get_user_by_id(self, uid: str) -> Any: ...


class PrimaryOwnerError(profile_update.ProfileUpdateError):
    """A safe-to-display owner setup error without credential values."""


def _call_auth_api(operation: Callable[[], T], failure_message: str) -> T:
    try:
        return operation()
    except (AuthError, httpx.HTTPError):
        raise PrimaryOwnerError(failure_message) from None


def find_target_and_existing_owner(admin: AuthAdmin, email: str = TARGET_EMAIL) -> tuple[Any, Any | None]:
    page = 1
    matches = []
    owners = []
    while True:
        users = _call_auth_api(
            lambda: admin.list_users(page=page, per_page=PAGE_SIZE),
            "Could not safely inspect Supabase Auth; no account was changed.",
        )
        if not isinstance(users, list):
            raise PrimaryOwnerError("Supabase Auth returned an invalid user list; no account was changed.")

        for user in users:
            stored_email = getattr(user, "email", None)
            if stored_email is not None and not isinstance(stored_email, str):
                raise PrimaryOwnerError("Supabase Auth returned invalid account data; no account was changed.")
            if isinstance(stored_email, str) and stored_email.casefold() == email.casefold():
                matches.append(user)

            app_metadata = getattr(user, "app_metadata", None) or {}
            if not isinstance(app_metadata, dict):
                raise PrimaryOwnerError("Supabase Auth returned invalid trusted metadata; no account was changed.")
            if app_metadata.get(OWNER_METADATA_KEY) is True:
                owners.append(user)

        if len(matches) > 1:
            raise PrimaryOwnerError("Multiple Auth users matched the target email; no account was changed.")
        if len(owners) > 1:
            raise PrimaryOwnerError("Multiple Primary Super Admin markers already exist; no account was changed.")
        if len(users) < PAGE_SIZE:
            break
        page += 1

    if not matches:
        raise PrimaryOwnerError("No existing Auth user matched the target email; no account was changed.")
    if owners and getattr(owners[0], "id", None) != getattr(matches[0], "id", None):
        raise PrimaryOwnerError("A different Primary Super Admin is already configured; no account was changed.")
    return matches[0], owners[0] if owners else None


def set_primary_superadmin(admin: AuthAdmin, email: str = TARGET_EMAIL) -> None:
    user, existing_owner = find_target_and_existing_owner(admin, email)
    user_id = getattr(user, "id", None)
    stored_email = getattr(user, "email", None)
    app_metadata = getattr(user, "app_metadata", None) or {}
    if (
        not isinstance(user_id, str)
        or not user_id
        or not isinstance(stored_email, str)
        or stored_email.casefold() != email.casefold()
        or not isinstance(app_metadata, dict)
        or app_metadata.get("role") != "superadmin"
        or app_metadata.get("status") != "active"
    ):
        raise PrimaryOwnerError(
            "The target must already be an active Super Admin; no account was changed."
        )

    expected_metadata = {**app_metadata, OWNER_METADATA_KEY: True}
    if existing_owner is None:
        _call_auth_api(
            lambda: admin.update_user_by_id(user_id, {"app_metadata": expected_metadata}),
            "Could not set the trusted Primary Super Admin marker; check the account before retrying.",
        )

    result = _call_auth_api(
        lambda: admin.get_user_by_id(user_id),
        "The owner marker was submitted, but Auth read-back failed; check the account before retrying.",
    )
    verified_user = result.user
    verified_metadata = getattr(verified_user, "app_metadata", None)
    if (
        getattr(verified_user, "id", None) != user_id
        or getattr(verified_user, "email", None) != stored_email
        or not isinstance(verified_metadata, dict)
        or verified_metadata != expected_metadata
    ):
        raise PrimaryOwnerError(
            "Auth read-back did not confirm the Primary Super Admin marker and preserved metadata."
        )


def confirm_target_email() -> bool:
    try:
        confirmation = input(
            f"Type {TARGET_EMAIL} to grant this account Primary Super Admin privileges: "
        ).strip()
    except (EOFError, KeyboardInterrupt):
        print("\nCancelled; no Auth request was made.", file=sys.stderr)
        return False
    if confirmation.casefold() != TARGET_EMAIL.casefold():
        print("Confirmation did not match; no Auth request was made.", file=sys.stderr)
        return False
    return True


def main() -> int:
    try:
        profile_update.load_local_environment()
        configuration = profile_update.load_configuration()
    except profile_update.ProfileUpdateError as error:
        print(str(error), file=sys.stderr)
        return 2

    if not confirm_target_email():
        return 1

    try:
        client = create_client(configuration.url, configuration.service_role_key)
        set_primary_superadmin(client.auth.admin)
    except PrimaryOwnerError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (AuthError, httpx.HTTPError, ValueError):
        print("Primary Super Admin setup failed; no secret values were displayed.", file=sys.stderr)
        return 1

    print(f"Verified the trusted Primary Super Admin marker for {TARGET_EMAIL}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
