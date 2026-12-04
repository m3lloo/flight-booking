"""Boundary validation for request input. Nothing here touches the database."""
from __future__ import annotations

import re
from datetime import date, datetime, timezone

from flask import request

from .errors import ApiError

IATA = re.compile(r"^[A-Z]{3}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
CABINS = ("ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST")


def today() -> date:
    return datetime.now(timezone.utc).date()


def parse_date(value: str | None, field: str, *, allow_past: bool = False) -> date:
    try:
        d = datetime.strptime(value or "", "%Y-%m-%d").date()
    except ValueError:
        raise ApiError(f"{field} must be a date in YYYY-MM-DD format", fields={field: "invalid"}) from None
    if not allow_past and d < today():
        raise ApiError(f"{field} cannot be in the past", fields={field: "past"})
    return d


def parse_int(value, field: str, lo: int, hi: int, default: int | None = None) -> int:
    if value in (None, ""):
        if default is None:
            raise ApiError(f"{field} is required", fields={field: "required"})
        return default
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise ApiError(f"{field} must be a number", fields={field: "invalid"}) from None
    if not lo <= n <= hi:
        raise ApiError(f"{field} must be between {lo} and {hi}", fields={field: "range"})
    return n


def parse_iata(value: str | None, field: str) -> str:
    code = (value or "").strip().upper()
    if not IATA.match(code):
        raise ApiError(
            f"{field} must be a 3-letter airport or city code", fields={field: "invalid"}
        )
    return code


def guest_details(data: dict) -> dict:
    """Validate the shared name / email / phone block of a booking request."""
    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    phone = str(data.get("phone") or "").strip()
    fields: dict[str, str] = {}
    if not 2 <= len(name) <= 200:
        fields["name"] = "Enter the full name of the traveller"
    if not EMAIL.match(email) or len(email) > 200:
        fields["email"] = "Enter a valid email address"
    if len(phone) > 30:
        fields["phone"] = "That phone number is too long"
    if fields:
        raise ApiError("Check the highlighted details", fields=fields)
    return {"name": name, "email": email, "phone": phone}


def json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Expected a JSON object body")
    return data


def optional_json() -> dict:
    """Like json_body, but an empty body is fine (for action endpoints such as cancel)."""
    if not request.get_data():
        return {}
    return json_body()
