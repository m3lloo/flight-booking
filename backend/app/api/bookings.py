from __future__ import annotations

from flask import Blueprint, jsonify, session

from ..errors import ApiError
from ..models import Booking
from ..validation import json_body
from ._shared import enforce_rate_limit

bp = Blueprint("bookings", __name__, url_prefix="/api/bookings")


@bp.get("/<reference>")
def show(reference: str):
    """Visible to the browser that made the booking; others use /lookup."""
    ref = reference.upper()
    if ref not in session.get("bookings", []):
        raise ApiError("Booking not found", 404, "not_found")
    booking = Booking.query.filter_by(reference=ref).first()
    if booking is None:
        raise ApiError("Booking not found", 404, "not_found")
    return jsonify(booking.to_dict())


@bp.post("/lookup")
def lookup():
    enforce_rate_limit("lookup", 10)
    data = json_body()
    ref = str(data.get("reference") or "").strip().upper()
    email = str(data.get("email") or "").strip().lower()
    booking = Booking.query.filter_by(reference=ref).first() if ref and email else None
    # One message for both misses, so references cannot be probed.
    if booking is None or booking.guest_email != email:
        raise ApiError("No booking matches that reference and email", 404, "not_found")
    return jsonify(booking.to_dict())
