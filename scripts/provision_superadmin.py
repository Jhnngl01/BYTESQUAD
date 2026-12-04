#!/usr/bin/env python3
"""Assign trusted Super Admin metadata to one existing Supabase Auth user."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, urlopen

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None


PAGE_SIZE = 1000
TIMEOUT_SECONDS = 30
PROJECT_ROOT = Path(__file__).resolve().parents[1]
SERVICE_KEY_PLACEHOLDER = "PASTE_YOUR_NEW_SECRET_KEY_HERE"


class AdminApiError(Exception):
    """A safe-to-display Supabase Admin API error."""


def load_local_environment() -> None:
    env_path = PROJECT_ROOT / ".env.local"
    if load_dotenv is not None:
        load_dotenv(env_path, override=False)
        return

    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return
    except OSError:
        raise AdminApiError("Could not read the root .env.local file.") from None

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

def api_request(base_url: str, service_key: str, method: str, path: str, payload: dict | None = None) -> dict:
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    request = Request(
        f"{base_url}/auth/v1{path}",
        data=body,
        method=method,
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            response_body = response.read()
    except HTTPError as error:
        raise AdminApiError(f"Supabase Admin API returned HTTP {error.code}.") from None
    except (URLError, TimeoutError):
        raise AdminApiError("Could not reach the Supabase Admin API.") from None

    try:
        result = json.loads(response_body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise AdminApiError("Supabase Admin API returned an invalid response.") from None
    if not isinstance(result, dict):
        raise AdminApiError("Supabase Admin API returned an unexpected response.")
    return result


def find_existing_user(base_url: str, service_key: str, email: str) -> dict:
    page = 1
    matches = []
    while True:
        query = urlencode({"page": page, "per_page": PAGE_SIZE})
        result = api_request(base_url, service_key, "GET", f"/admin/users?{query}")
        users = result.get("users")
        if not isinstance(users, list):
            raise AdminApiError("Supabase Admin API did not return a user list.")
        matches.extend(
            user for user in users
            if isinstance(user, dict)
            and isinstance(user.get("email"), str)
            and user["email"].casefold() == email.casefold()
        )
        if len(users) < PAGE_SIZE:
            break
        page += 1

    if not matches:
        raise AdminApiError("No existing Supabase Auth user matches that email; no account was changed.")
    if len(matches) != 1:
        raise AdminApiError("More than one Auth user matched that email; no account was changed.")
    return matches[0]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email", help="Exact email address of the already-created Auth user")
    args = parser.parse_args()
    email = args.email.strip()
    if not email or "@" not in email:
        parser.error("Provide a valid target email address.")

    try:
        load_local_environment()
    except AdminApiError as error:
        print(str(error), file=sys.stderr)
        return 2

    base_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    missing = []
    if not base_url:
        missing.append("SUPABASE_URL")
    if not service_key or service_key == SERVICE_KEY_PLACEHOLDER:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if missing:
        print(
            f"Set {', '.join(missing)} in the root .env.local file or environment. "
            "Replace the service-role key placeholder with your new secret key.",
            file=sys.stderr,
        )
        return 2

    parsed_url = urlparse(base_url)
    if parsed_url.scheme not in {"https", "http"} or not parsed_url.netloc:
        print("Set SUPABASE_URL to the existing Supabase project URL.", file=sys.stderr)
        return 2
    config_path = Path(__file__).resolve().parents[1] / "Dashboard" / "supabase-config.js"
    try:
        config_contents = config_path.read_text(encoding="utf-8")
    except OSError:
        print("Could not read the existing frontend Supabase project configuration.", file=sys.stderr)
        return 2
    config_match = re.search(r'url:\s*"([^"]+)"', config_contents)
    if not config_match or base_url != config_match.group(1).rstrip("/"):
        print("SUPABASE_URL does not match the project's existing frontend configuration.", file=sys.stderr)
        return 2

    try:
        user = find_existing_user(base_url, service_key, email)
        user_id = user.get("id")
        stored_email = user.get("email")
        metadata = user.get("app_metadata")
        if not isinstance(user_id, str) or not user_id or not isinstance(stored_email, str):
            raise AdminApiError("The matched Auth user is missing required identity fields.")
        if not isinstance(metadata, dict):
            raise AdminApiError("The matched Auth user has invalid trusted metadata; no account was changed.")

        print(f"Target existing Auth user: {stored_email}")
        confirmation = input("Type that exact email to assign role=superadmin and status=active: ").strip()
        if confirmation.casefold() != stored_email.casefold():
            print("Confirmation did not match; no account was changed.", file=sys.stderr)
            return 1

        updated_metadata = {**metadata, "role": "superadmin", "status": "active"}
        user_path = f"/admin/users/{quote(user_id, safe='')}"
        api_request(base_url, service_key, "PUT", user_path, {"app_metadata": updated_metadata})
        verified_user = api_request(base_url, service_key, "GET", user_path)
        verified_metadata = verified_user.get("app_metadata")
        if (
            verified_user.get("id") != user_id
            or not isinstance(verified_metadata, dict)
            or verified_metadata.get("role") != "superadmin"
            or verified_metadata.get("status") != "active"
        ):
            raise AdminApiError("Supabase did not confirm the requested metadata update.")

        print(f"Verified trusted Super Admin assignment for {stored_email}.")
        return 0
    except AdminApiError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (EOFError, KeyboardInterrupt):
        print("\nCancelled; no additional account changes were made.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
