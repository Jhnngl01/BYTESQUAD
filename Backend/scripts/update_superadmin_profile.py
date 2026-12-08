#!/usr/bin/env python3
"""Update profile metadata for the reviewed existing Hope ERP Super Admin."""

from __future__ import annotations

import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Mapping, Protocol, TypeVar
from urllib.parse import urlparse

import httpx
from supabase import create_client
from supabase_auth.errors import AuthError
from supabase_auth.types import AdminUserAttributes, User, UserResponse

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None


PROJECT_ROOT = Path(__file__).resolve().parents[2]
TARGET_EMAIL = "john01angelojuanillo@gmail.com"
PROFILE_METADATA = {
    "first_name": "John Angelo",
    "last_name": "Juanillo",
    "full_name": "John Angelo Juanillo",
}
PAGE_SIZE = 1000
SERVICE_KEY_PLACEHOLDER = "PASTE_YOUR_NEW_SECRET_KEY_HERE"

T = TypeVar("T")


class AuthAdmin(Protocol):
    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[User]: ...

    def update_user_by_id(self, uid: str, attributes: AdminUserAttributes) -> UserResponse: ...

    def get_user_by_id(self, uid: str) -> UserResponse: ...


class ProfileUpdateError(Exception):
    """A safe-to-display profile update error that contains no credential values."""


class MissingUserError(ProfileUpdateError):
    """No Auth user has the target email."""


class DuplicateUserError(ProfileUpdateError):
    """More than one Auth user has the target email."""


class RoleMismatchError(ProfileUpdateError):
    """The existing account is not an active Super Admin."""


@dataclass(frozen=True)
class SupabaseConfiguration:
    url: str
    service_role_key: str = field(repr=False)


def load_local_environment(project_root: Path = PROJECT_ROOT) -> None:
    env_path = project_root / ".env.local"
    if load_dotenv is not None:
        load_dotenv(env_path, override=False)
        return

    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return
    except OSError:
        raise ProfileUpdateError("Could not read the repository-root .env.local file.") from None

    for line in lines:
        entry = line.strip()
        if not entry or entry.startswith("#"):
            continue
        if entry.startswith("export "):
            entry = entry[7:].lstrip()
        name, separator, value = entry.partition("=")
        if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name.strip()):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        else:
            value = re.split(r"\s+#", value, maxsplit=1)[0].rstrip()
        os.environ.setdefault(name.strip(), value)


def load_configuration(
    project_root: Path = PROJECT_ROOT,
    environ: Mapping[str, str] | None = None,
) -> SupabaseConfiguration:
    settings = os.environ if environ is None else environ
    url = settings.get("SUPABASE_URL", "").strip().rstrip("/")
    service_role_key = settings.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    missing = []
    if not url:
        missing.append("SUPABASE_URL")
    if not service_role_key or service_role_key == SERVICE_KEY_PLACEHOLDER:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if missing:
        raise ProfileUpdateError(
            f"Set {', '.join(missing)} in the repository-root .env.local file or process environment."
        )

    parsed_url = urlparse(url)
    if (
        parsed_url.scheme != "https"
        or not parsed_url.netloc
        or parsed_url.username
        or parsed_url.password
        or parsed_url.query
        or parsed_url.fragment
    ):
        raise ProfileUpdateError("SUPABASE_URL must be the HTTPS URL of the configured project.")

    frontend_config = project_root / "Frontend" / "Dashboard" / "supabase-config.js"
    try:
        config_contents = frontend_config.read_text(encoding="utf-8")
    except OSError:
        raise ProfileUpdateError("Could not read the dashboard's Supabase project configuration.") from None
    config_match = re.search(r'url:\s*"([^"]+)"', config_contents)
    if not config_match or url != config_match.group(1).strip().rstrip("/"):
        raise ProfileUpdateError(
            "SUPABASE_URL does not match the project's dashboard configuration."
        )

    return SupabaseConfiguration(url=url, service_role_key=service_role_key)


def _call_auth_api(operation: Callable[[], T], failure_message: str) -> T:
    try:
        return operation()
    except (AuthError, httpx.HTTPError):
        raise ProfileUpdateError(failure_message) from None


def find_existing_user(admin: AuthAdmin, email: str = TARGET_EMAIL) -> User:
    page = 1
    matches = []
    while True:
        users = _call_auth_api(
            lambda: admin.list_users(page=page, per_page=PAGE_SIZE),
            "Could not safely search Supabase Auth; no account was changed.",
        )
        if not isinstance(users, list):
            raise ProfileUpdateError("Supabase Auth returned an invalid user list; no account was changed.")
        for user in users:
            if not hasattr(user, "email"):
                raise ProfileUpdateError(
                    "Supabase Auth returned invalid user data; no account was changed."
                )
            stored_email = user.email
            if stored_email is not None and not isinstance(stored_email, str):
                raise ProfileUpdateError(
                    "Supabase Auth returned invalid user data; no account was changed."
                )
            if isinstance(stored_email, str) and stored_email.casefold() == email.casefold():
                matches.append(user)
        if len(matches) > 1:
            raise DuplicateUserError(
                "More than one Auth user matched the target email; no account was changed."
            )
        if len(users) < PAGE_SIZE:
            break
        page += 1

    if not matches:
        raise MissingUserError(
            "No existing Supabase Auth user matches the target email; no account was changed."
        )
    return matches[0]


def _metadata_matches(actual: object, expected: Mapping[str, Any]) -> bool:
    return isinstance(actual, dict) and all(actual.get(key) == value for key, value in expected.items())


def update_existing_superadmin_profile(
    admin: AuthAdmin,
    email: str = TARGET_EMAIL,
) -> None:
    user = find_existing_user(admin, email)
    user_id = user.id
    stored_email = user.email
    app_metadata = user.app_metadata
    if (
        not isinstance(user_id, str)
        or not user_id
        or not isinstance(stored_email, str)
        or stored_email.casefold() != email.casefold()
    ):
        raise ProfileUpdateError("The matched Auth user is missing required identity fields; no account was changed.")
    if not isinstance(app_metadata, dict):
        raise ProfileUpdateError("The matched Auth user has invalid trusted metadata; no account was changed.")

    role = app_metadata.get("role")
    status = app_metadata.get("status")
    if role != "superadmin":
        role_label = role if isinstance(role, str) and role else "missing or invalid"
        raise RoleMismatchError(
            f"The existing account role is {role_label}; it must already be superadmin. "
            "No account was changed."
        )
    if status != "active":
        status_label = status if isinstance(status, str) and status else "missing or invalid"
        raise RoleMismatchError(
            f"The existing account status is {status_label}; it must already be active. "
            "No account was changed."
        )

    existing_user_metadata = user.user_metadata
    if existing_user_metadata is None:
        existing_user_metadata = {}
    if not isinstance(existing_user_metadata, dict):
        raise ProfileUpdateError("The matched Auth user has invalid profile metadata; no account was changed.")

    original_app_metadata = dict(app_metadata)
    original_email_confirmed_at = getattr(user, "email_confirmed_at", None)
    expected_user_metadata = {**existing_user_metadata, **PROFILE_METADATA}
    _call_auth_api(
        lambda: admin.update_user_by_id(
            user_id,
            {"user_metadata": expected_user_metadata},
        ),
        "Could not confirm the profile update; only user_metadata was submitted. "
        "Check the account before retrying.",
    )

    response = _call_auth_api(
        lambda: admin.get_user_by_id(user_id),
        "The profile update was submitted, but Auth read-back failed; check the account before retrying.",
    )
    verified_user = response.user
    verified_email = verified_user.email
    if (
        verified_user.id != user_id
        or not isinstance(verified_email, str)
        or verified_email != stored_email
        or not _metadata_matches(verified_user.user_metadata, expected_user_metadata)
        or verified_user.app_metadata != original_app_metadata
        or getattr(verified_user, "email_confirmed_at", None) != original_email_confirmed_at
    ):
        raise ProfileUpdateError(
            "Auth read-back did not confirm the profile update and preserved account state; "
            "check the account before retrying."
        )


def confirm_target_email() -> bool:
    try:
        confirmation = input(
            f"Type {TARGET_EMAIL} to update only the existing user's profile metadata: "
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
        load_local_environment()
        configuration = load_configuration()
    except ProfileUpdateError as error:
        print(str(error), file=sys.stderr)
        return 2

    if not confirm_target_email():
        return 1

    try:
        client = create_client(configuration.url, configuration.service_role_key)
        update_existing_superadmin_profile(client.auth.admin)
    except ProfileUpdateError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (AuthError, httpx.HTTPError, ValueError):
        print("Supabase profile update could not be completed; no secret values were displayed.", file=sys.stderr)
        return 1

    print(f"Verified the profile metadata for the existing Super Admin {TARGET_EMAIL}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
