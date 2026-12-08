#!/usr/bin/env python3
"""Invite and securely provision the reviewed initial Hope ERP Super Admin."""

from __future__ import annotations

import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Mapping, Protocol, TypeVar
from urllib.parse import parse_qs, urlparse

import httpx
from supabase import create_client
from supabase_auth.errors import AuthError
from supabase_auth.types import AdminUserAttributes, InviteUserByEmailOptions, User, UserResponse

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
TRUSTED_APP_METADATA = {
    "role": "superadmin",
    "status": "active",
}
PAGE_SIZE = 1000
SERVICE_KEY_PLACEHOLDER = "PASTE_YOUR_NEW_SECRET_KEY_HERE"

T = TypeVar("T")


class AuthAdmin(Protocol):
    def list_users(self, page: int | None = None, per_page: int | None = None) -> list[User]: ...

    def invite_user_by_email(
        self,
        email: str,
        options: InviteUserByEmailOptions | None = None,
    ) -> UserResponse: ...

    def update_user_by_id(self, uid: str, attributes: AdminUserAttributes) -> UserResponse: ...

    def get_user_by_id(self, uid: str) -> UserResponse: ...


class ProvisioningError(Exception):
    """A safe-to-display provisioning error that contains no credential values."""


class ExistingAccountError(ProvisioningError):
    """The target email already belongs to an Auth account."""


@dataclass(frozen=True)
class SupabaseConfiguration:
    url: str
    auth_redirect_url: str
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
        raise ProvisioningError("Could not read the repository-root .env.local file.") from None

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
    auth_redirect_url = settings.get("SUPABASE_AUTH_REDIRECT_URL", "").strip()
    service_role_key = settings.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    missing = []
    if not url:
        missing.append("SUPABASE_URL")
    if not auth_redirect_url:
        missing.append("SUPABASE_AUTH_REDIRECT_URL")
    if not service_role_key or service_role_key == SERVICE_KEY_PLACEHOLDER:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if missing:
        names = ", ".join(missing)
        raise ProvisioningError(
            f"Set {names} in the repository-root .env.local file or process environment."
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
        raise ProvisioningError("SUPABASE_URL must be the HTTPS URL of the configured project.")

    parsed_redirect = urlparse(auth_redirect_url)
    if (
        parsed_redirect.scheme != "https"
        or not parsed_redirect.netloc
        or parsed_redirect.username
        or parsed_redirect.password
        or parsed_redirect.fragment
        or not parsed_redirect.path.lower().endswith("/login/index.html")
        or parse_qs(parsed_redirect.query).get("update-password") != ["1"]
    ):
        raise ProvisioningError(
            "SUPABASE_AUTH_REDIRECT_URL must be an HTTPS Login URL ending in "
            "/Frontend/Login/index.html?update-password=1."
        )

    frontend_config = project_root / "Frontend" / "Dashboard" / "supabase-config.js"
    try:
        config_contents = frontend_config.read_text(encoding="utf-8")
    except OSError:
        raise ProvisioningError("Could not read the dashboard's Supabase project configuration.") from None
    config_match = re.search(r'url:\s*"([^"]+)"', config_contents)
    if not config_match or url != config_match.group(1).strip().rstrip("/"):
        raise ProvisioningError(
            "SUPABASE_URL does not match the project's dashboard configuration."
        )

    return SupabaseConfiguration(
        url=url,
        auth_redirect_url=auth_redirect_url,
        service_role_key=service_role_key,
    )


def _call_auth_api(
    operation: Callable[[], T],
    failure_message: str,
) -> T:
    try:
        return operation()
    except (AuthError, httpx.HTTPError):
        raise ProvisioningError(failure_message) from None


def ensure_email_is_new(admin: AuthAdmin, email: str = TARGET_EMAIL) -> None:
    page = 1
    while True:
        users = _call_auth_api(
            lambda: admin.list_users(page=page, per_page=PAGE_SIZE),
            "Could not safely check Auth for an existing account; no invitation was attempted.",
        )
        if not isinstance(users, list):
            raise ProvisioningError(
                "Supabase Auth returned an invalid user list; no invitation was attempted."
            )
        for user in users:
            stored_email = user.email
            if isinstance(stored_email, str) and stored_email.casefold() == email.casefold():
                raise ExistingAccountError(
                    "The target email already belongs to an Auth account; no invitation was sent."
                )
        if len(users) < PAGE_SIZE:
            return
        page += 1


def _metadata_matches(actual: object, expected: Mapping[str, str]) -> bool:
    return isinstance(actual, dict) and all(actual.get(key) == value for key, value in expected.items())


def provision_new_superadmin(
    admin: AuthAdmin,
    auth_redirect_url: str,
    email: str = TARGET_EMAIL,
) -> None:
    ensure_email_is_new(admin, email)

    invitation = _call_auth_api(
        lambda: admin.invite_user_by_email(
            email,
            options={
                "data": dict(PROFILE_METADATA),
                "redirect_to": auth_redirect_url,
            },
        ),
        "Supabase Auth did not confirm the invitation; no role update was attempted.",
    )
    invited_user = invitation.user
    invited_id = invited_user.id
    invited_email = invited_user.email
    invited_at = invited_user.invited_at
    invited_app_metadata = invited_user.app_metadata

    if (
        not isinstance(invited_id, str)
        or not invited_id
        or not isinstance(invited_email, str)
        or invited_email.casefold() != email.casefold()
        or invited_at is None
    ):
        raise ProvisioningError(
            "The invitation response did not confirm a new invited account; "
            "do not retry until Auth is checked."
        )
    if not _metadata_matches(invited_user.user_metadata, PROFILE_METADATA):
        raise ProvisioningError(
            "The invite was accepted, but profile metadata was not confirmed; "
            "no Super Admin role was assigned. Do not retry until Auth is checked."
        )
    if not isinstance(invited_app_metadata, dict):
        raise ProvisioningError(
            "The invitation returned invalid trusted metadata; no role update was attempted."
        )
    if "role" in invited_app_metadata or "status" in invited_app_metadata:
        raise ProvisioningError(
            "The invitation returned an account with existing role or status metadata; "
            "no role update was attempted."
        )

    app_metadata = {**invited_app_metadata, **TRUSTED_APP_METADATA}
    _call_auth_api(
        lambda: admin.update_user_by_id(
            invited_id,
            {"app_metadata": app_metadata},
        ),
        "Supabase accepted the invitation but could not assign the trusted role; "
        "the account may exist. Do not rerun this script.",
    )

    verified_response = _call_auth_api(
        lambda: admin.get_user_by_id(invited_id),
        "The invitation and role update were submitted, but Auth read-back failed; "
        "the account may exist. Do not rerun this script.",
    )
    verified_user = verified_response.user
    verified_app_metadata = verified_user.app_metadata
    verified_profile_metadata = verified_user.user_metadata
    verified_email = verified_user.email

    if (
        verified_user.id != invited_id
        or not isinstance(verified_email, str)
        or verified_email.casefold() != email.casefold()
        or not _metadata_matches(verified_profile_metadata, PROFILE_METADATA)
        or not _metadata_matches(verified_app_metadata, TRUSTED_APP_METADATA)
        or verified_user.invited_at is None
    ):
        raise ProvisioningError(
            "Auth read-back did not confirm the invited email and both metadata groups; "
            "the account may exist. Do not rerun this script."
        )


def confirm_target_email() -> bool:
    try:
        confirmation = input(
            f"Type {TARGET_EMAIL} to send the invitation and assign Super Admin access: "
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
    except ProvisioningError as error:
        print(str(error), file=sys.stderr)
        return 2

    if not confirm_target_email():
        return 1

    try:
        client = create_client(configuration.url, configuration.service_role_key)
        provision_new_superadmin(client.auth.admin, configuration.auth_redirect_url)
    except ProvisioningError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (AuthError, httpx.HTTPError, ValueError):
        print("Supabase provisioning could not be completed; no secret values were displayed.", file=sys.stderr)
        return 1

    print(f"Supabase Auth accepted an invitation for {TARGET_EMAIL}.")
    print("Verified the email, profile metadata, and trusted Super Admin role/status.")
    print("The recipient must accept the invitation and set a password before signing in.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
