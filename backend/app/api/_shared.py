"""Helpers shared by the API blueprints."""
from __future__ import annotations

from flask import current_app, request, session

from ..errors import ApiError
from ..services import cache, rate_limit
from ..services.amadeus import AmadeusClient, AmadeusError


def amadeus_client() -> AmadeusClient:
    cfg = current_app.config
    return AmadeusClient(
        cfg["AMADEUS_API_KEY"],
        cfg["AMADEUS_API_SECRET"],
        cfg["AMADEUS_BASE_URL"],
        cfg["AMADEUS_CURRENCY"],
    )


def amadeus_configured() -> bool:
    cfg = current_app.config
    return bool(cfg["AMADEUS_API_KEY"] and cfg["AMADEUS_API_SECRET"])


def client_ip() -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    return (forwarded.split(",")[0].strip() or request.remote_addr or "unknown")


def enforce_rate_limit(scope: str, limit: int | None = None) -> None:
    cfg = current_app.config
    if rate_limit.limited(
        f"{scope}:{client_ip()}", limit or cfg["RATE_LIMIT_MAX"], cfg["RATE_LIMIT_PERIOD"]
    ):
        raise ApiError("Too many requests. Please wait a moment.", 429, "rate_limited")


def find_offer(search_id: str | None, offer_id: str | None, kind: str) -> dict:
    offers = cache.load(search_id)
    offer = next((o for o in offers or [] if o.get("id") == offer_id), None)
    if offer is None or offer.get("kind") != kind:
        raise ApiError(
            "These results have expired. Please search again.", 410, "offer_expired"
        )
    return offer


def remember_booking(reference: str) -> None:
    refs = session.get("bookings", [])
    session["bookings"] = [*refs[-19:], reference]
    session.permanent = True


__all__ = [
    "AmadeusError",
    "amadeus_client",
    "amadeus_configured",
    "enforce_rate_limit",
    "find_offer",
    "remember_booking",
]
