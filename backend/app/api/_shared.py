"""Helpers shared by the API blueprints."""
from __future__ import annotations

from flask import current_app, request, session

from ..errors import ApiError
from ..extensions import db
from ..models import Booking, User
from ..services import cache, rate_limit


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


# ── Who is asking ────────────────────────────────────────


def current_user() -> User | None:
    uid = session.get("user_id")
    return db.session.get(User, uid) if uid else None


def require_user() -> User:
    user = current_user()
    if user is None:
        raise ApiError("Sign in to continue", 401, "auth_required")
    return user


def is_admin(user: User | None) -> bool:
    return bool(user and user.is_admin(current_app.config["ADMIN_EMAILS"]))


def require_admin() -> User:
    user = require_user()
    if not is_admin(user):
        raise ApiError("You do not have access to this", 403, "forbidden")
    return user


def user_dict(user: User) -> dict:
    return user.to_dict(current_app.config["ADMIN_EMAILS"])


def claim_session_bookings(user: User) -> None:
    """After sign-in, attach bookings made in this browser to the account."""
    refs = session.get("bookings", [])
    if not refs:
        return
    rows = db.session.query(Booking).filter(Booking.reference.in_(refs), Booking.user_id.is_(None)).all()
    for b in rows:
        b.user_id = user.id
    if rows:
        db.session.commit()


def authorize_booking(reference: str, email: str | None = None) -> Booking:
    """A booking, if this browser made it, this account owns it, or the right email is given.

    Every miss answers the same 404 so references cannot be probed.
    """
    ref = (reference or "").strip().upper()
    booking = db.session.query(Booking).filter_by(reference=ref).first() if ref else None
    miss = ApiError("Booking not found", 404, "not_found")
    if booking is None:
        raise miss
    if ref in session.get("bookings", []):
        return booking
    user = current_user()
    if user and (booking.user_id == user.id or is_admin(user)):
        return booking
    if email and booking.guest_email == str(email).strip().lower():
        return booking
    raise miss


__all__ = [
    "authorize_booking",
    "claim_session_bookings",
    "current_user",
    "enforce_rate_limit",
    "find_offer",
    "is_admin",
    "remember_booking",
    "require_admin",
    "require_user",
    "user_dict",
]
