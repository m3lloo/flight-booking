"""Looking up and managing a booking: cancel, pay, check in, tickets, email, review."""
from __future__ import annotations

from flask import Blueprint, Response, jsonify, session
from sqlalchemy.exc import IntegrityError

from ..errors import ApiError
from ..extensions import db
from ..models import Booking, Hotel, Review
from ..services import checkin, checkout, documents, notify, policy, serialize
from ..validation import json_body, optional_json, parse_int
from ._shared import authorize_booking, current_user, enforce_rate_limit

bp = Blueprint("bookings", __name__, url_prefix="/api/bookings")


def _owned(reference: str, data: dict | None = None) -> Booking:
    """Authorise by session, account or the booking email in the request body."""
    return authorize_booking(reference, (data or {}).get("email"))


def _pdf(data: bytes, name: str) -> Response:
    return Response(
        data,
        mimetype="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )


def _render(fn, *args) -> bytes:
    try:
        return fn(*args)
    except ImportError:
        raise ApiError("PDF tickets are not available on this server", 503, "unavailable") from None


@bp.get("/<reference>")
def show(reference: str):
    """Visible to the browser that made the booking and to its account; others use /lookup."""
    ref = reference.upper()
    user = current_user()
    owner = ref in session.get("bookings", [])
    booking = Booking.query.filter_by(reference=ref).first()
    if booking is None or not (owner or (user and booking.user_id == user.id)):
        raise ApiError("Booking not found", 404, "not_found")
    checkout.expire_pending()
    return jsonify(serialize.booking_dict(booking))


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
    checkout.expire_pending()
    return jsonify(serialize.booking_dict(booking))


@bp.post("/<reference>/cancel-quote")
def cancel_quote(reference: str):
    enforce_rate_limit("manage", 30)
    booking = _owned(reference, optional_json())
    return jsonify(policy.refund_quote(booking))


@bp.post("/<reference>/cancel")
def cancel(reference: str):
    enforce_rate_limit("manage", 10)
    data = optional_json()
    booking = _owned(reference, data)
    result = checkout.cancel(booking)
    notify.cancellation(booking, result["refund"])
    return jsonify({"booking": serialize.booking_dict(booking), "refund": result["refund"]})


@bp.post("/<reference>/pay")
def pay(reference: str):
    enforce_rate_limit("book", 10)
    data = json_body()
    booking = _owned(reference, data)
    checkout.pay_pending(booking, data.get("payment"))
    notify.confirmation(booking)
    return jsonify(serialize.booking_dict(booking))


@bp.patch("/<reference>")
def update(reference: str):
    """Change the contact phone number or a traveller's name and passport details."""
    enforce_rate_limit("manage", 20)
    data = json_body()
    booking = _owned(reference, data)
    if booking.status not in ("pending", "confirmed"):
        raise ApiError("This booking can no longer be changed", 409, "conflict")
    problems: dict[str, str] = {}
    if "phone" in data:
        phone = str(data["phone"] or "").strip()
        if len(phone) > 30:
            problems["phone"] = "That phone number is too long"
        else:
            booking.guest_phone = phone
    for entry in data.get("travellers") or []:
        row = next((t for t in booking.travellers if t.position == entry.get("position")), None)
        if row is None:
            continue
        if "fullName" in entry:
            name = str(entry["fullName"] or "").strip()
            if not 2 <= len(name) <= 200:
                problems[f"traveller{row.position}.fullName"] = "Enter the full name"
            else:
                row.full_name = name
        if "passportNo" in entry:
            row.passport_no = (str(entry["passportNo"] or "").strip().upper().replace(" ", "")[:30]) or None
        if "nationality" in entry:
            row.nationality = (str(entry["nationality"] or "").strip()[:60]) or None
    if problems:
        db.session.rollback()
        raise ApiError("Check the highlighted details", fields=problems)
    db.session.commit()
    return jsonify(serialize.booking_dict(booking))


@bp.post("/<reference>/checkin")
def check_in(reference: str):
    enforce_rate_limit("manage", 10)
    data = json_body()
    booking = _owned(reference, data)
    leg = str(data.get("leg") or "out")
    checkin.check_in(booking, leg)
    return jsonify(serialize.booking_dict(booking))


@bp.post("/<reference>/ticket")
def ticket(reference: str):
    enforce_rate_limit("ticket", 20)
    booking = _owned(reference, optional_json())
    return _pdf(_render(documents.eticket_pdf, booking), f"pasaje-{booking.reference}.pdf")


@bp.post("/<reference>/boarding-pass")
def boarding_pass(reference: str):
    enforce_rate_limit("ticket", 20)
    data = optional_json()
    booking = _owned(reference, data)
    leg = data.get("leg")
    if not [p for p in booking.boarding_passes if leg in (None, p.leg)]:
        raise ApiError("Check in first to get your boarding pass", 409, "conflict")
    return _pdf(_render(documents.boarding_pass_pdf, booking, leg), f"boarding-{booking.reference}.pdf")


@bp.post("/<reference>/resend")
def resend(reference: str):
    enforce_rate_limit("resend", 5)
    booking = _owned(reference, optional_json())
    status = notify.confirmation(booking)
    return jsonify({"status": status})


@bp.post("/<reference>/review")
def review(reference: str):
    enforce_rate_limit("manage", 10)
    data = json_body()
    booking = _owned(reference, data)
    if not serialize.can_review(booking):
        raise ApiError("You can review a stay once you have checked out", 409, "conflict")
    rating = parse_int(data.get("rating"), "rating", 1, 5)
    title = str(data.get("title") or "").strip()[:120]
    body = str(data.get("body") or "").strip()[:2000]
    hotel = db.session.get(Hotel, booking.hotel_id)
    author = (booking.guest_name.split() or ["Guest"])[0][:40]
    db.session.add(
        Review(
            hotel_id=hotel.id,
            booking_id=booking.id,
            user_id=booking.user_id,
            author_name=author,
            rating=rating,
            title=title,
            body=body,
        )
    )
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("You have already reviewed this stay", 409, "conflict") from None
    return jsonify({"ok": True, "booking": serialize.booking_dict(booking)}), 201
