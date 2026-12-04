"""Booking -> JSON for the API."""
from __future__ import annotations

from ..extensions import db
from ..models import Booking, Review, loads
from . import checkin, policy


def _item(booking: Booking) -> dict | None:
    if booking.flight is not None:
        return booking.flight.to_dict()
    if booking.hotel is not None:
        return booking.hotel.to_dict()
    if booking.car is not None:
        return booking.car.to_dict()
    if booking.tour is not None:
        return booking.tour.to_dict()
    return None


def has_review(booking: Booking) -> bool:
    return db.session.query(Review.id).filter_by(booking_id=booking.id).first() is not None


def can_review(booking: Booking) -> bool:
    return (
        booking.booking_type in ("hotel", "bundle")
        and booking.status == "confirmed"
        and booking.check_out is not None
        and booking.check_out <= policy.local_now().date()
        and not has_review(booking)
    )


def booking_dict(booking: Booking, *, detail: bool = True) -> dict:
    """The traveller's view. ``detail`` adds lines, payments, check-in and policy."""
    base = {
        "reference": booking.reference,
        "type": booking.booking_type,
        "status": booking.status,
        "paymentStatus": booking.payment_status,
        "guestName": booking.guest_name,
        "guestEmail": booking.guest_email,
        "guestPhone": booking.guest_phone,
        "passengers": booking.passengers,
        "rooms": booking.rooms,
        "roomType": booking.room_type,
        "checkIn": booking.check_in.isoformat() if booking.check_in else None,
        "checkOut": booking.check_out.isoformat() if booking.check_out else None,
        "currency": booking.currency,
        "totalPrice": booking.total_price,
        "createdAt": booking.created_at.isoformat() if booking.created_at else None,
        "item": _item(booking),
        "returnItem": booking.return_flight.to_dict() if booking.return_flight is not None else None,
        "hotel": booking.hotel.to_dict() if booking.booking_type == "bundle" and booking.hotel is not None else None,
    }
    if not detail:
        return base
    cancellation = policy.refund_quote(booking)
    legs = checkin.status(booking)
    names = checkin.traveller_names(booking)
    base.update(
        {
            "subtotal": booking.subtotal if booking.subtotal is not None else booking.total_price,
            "discountTotal": booking.discount_total,
            "promoCode": booking.promo_code,
            "pointsRedeemed": booking.points_redeemed,
            "pointsValue": booking.points_value,
            "paymentDue": booking.payment_due.isoformat() if booking.payment_due else None,
            "refundAmount": booking.refund_amount,
            "cancelledAt": booking.cancelled_at.isoformat() if booking.cancelled_at else None,
            "cancelReason": booking.cancel_reason,
            "travellers": [{**t.to_dict()} for t in booking.travellers]
            or [{"position": i, "fullName": n} for i, n in enumerate(names)],
            "extras": [e.to_dict() for e in booking.extras],
            "seats": [
                {"leg": s.leg, "passengerIndex": s.passenger_index, "seat": s.seat_code, "price": s.price}
                for s in booking.seats
            ],
            "lines": loads(booking.price_lines, []),
            "payments": [p.to_dict() for p in booking.payments],
            "checkInLegs": legs,
            "boardingPasses": [checkin.pass_dict(p, names) for p in booking.boarding_passes],
            "cancellation": cancellation,
            "actions": {
                "canCancel": cancellation["allowed"],
                "canPay": booking.status == "pending",
                "canCheckIn": any(leg["open"] and not leg["done"] for leg in legs),
                "canReview": can_review(booking),
                "hasReview": has_review(booking),
            },
        }
    )
    return base
