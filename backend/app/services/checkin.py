"""Online check-in and boarding passes. Opens 24 hours before departure, closes 1 hour before."""
from __future__ import annotations

import hashlib
from datetime import timedelta

from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..errors import ApiError
from ..extensions import db
from ..models import BoardingPass, Booking, BookingSeat, Flight
from . import policy, seats

OPENS_HOURS = 24
CLOSES_HOURS = 1


def traveller_names(booking: Booking) -> list[str]:
    """Stored names, or the lead guest plus numbered placeholders for older bookings."""
    names = [t.full_name for t in booking.travellers]
    count = booking.passengers or 1
    if len(names) >= count:
        return names[:count]
    base = names or [booking.guest_name]
    return base + [f"Traveller {i + 1}" for i in range(len(base), count)]


def _legs(booking: Booking) -> list[tuple[str, Flight]]:
    out = []
    if booking.flight is not None:
        out.append(("out", booking.flight))
    if booking.return_flight is not None:
        out.append(("ret", booking.return_flight))
    return out


def status(booking: Booking) -> list[dict]:
    if booking.booking_type not in ("flight", "bundle"):
        return []
    done = {(p.leg) for p in booking.boarding_passes}
    now = policy.local_now()
    rows = []
    for leg, f in _legs(booking):
        opens = f.departure_time - timedelta(hours=OPENS_HOURS)
        closes = f.departure_time - timedelta(hours=CLOSES_HOURS)
        rows.append(
            {
                "leg": leg,
                "flightId": f.id,
                "flightNumber": f.flight_number,
                "origin": f.origin,
                "destination": f.destination,
                "departureTime": f.departure_time.isoformat(),
                "opensAt": opens.isoformat(),
                "closesAt": closes.isoformat(),
                "open": booking.status == "confirmed" and opens <= now <= closes,
                "done": leg in done,
            }
        )
    return rows


def _gate(flight: Flight) -> str:
    h = hashlib.sha256(f"{flight.flight_number}{flight.departure_time:%Y%m%d}".encode()).digest()
    return f"{'ABCD'[h[0] % 4]}{h[1] % 24 + 1}"


def _group(code: str) -> int:
    row = int(code[:-1])
    return 1 if row <= 6 else 2 if row <= 16 else 3


def check_in(booking: Booking, leg: str) -> list[BoardingPass]:
    info = next((s for s in status(booking) if s["leg"] == leg), None)
    if info is None:
        raise ApiError("That flight is not part of this booking", 404, "not_found")
    if booking.status != "confirmed":
        raise ApiError("Only paid, confirmed bookings can check in", 409, "conflict")
    if info["done"]:
        return [p for p in booking.boarding_passes if p.leg == leg]
    if not info["open"]:
        raise ApiError(
            "Check-in opens 24 hours before departure and closes 1 hour before.", 409, "checkin_closed"
        )
    flight = booking.flight if leg == "out" else booking.return_flight
    names = traveller_names(booking)
    held = {s.passenger_index: s.seat_code for s in booking.seats if s.flight_id == flight.id}
    missing = [i for i in range(len(names)) if i not in held]
    try:
        if missing:
            offer_like = {**flight.to_dict(), "source": flight.source, "dbId": flight.id}
            for idx, code in zip(missing, seats.auto_assign(flight.id, offer_like, len(missing), set(held.values())), strict=True):
                with db.session.begin_nested():
                    booking.seats.append(BookingSeat(flight_id=flight.id, passenger_index=idx, leg=leg, seat_code=code, price=0))
                    db.session.flush()
                held[idx] = code
        boarding = flight.departure_time - timedelta(minutes=40)
        for idx in range(len(names)):
            booking.boarding_passes.append(
                BoardingPass(
                    flight_id=flight.id,
                    passenger_index=idx,
                    leg=leg,
                    seat_code=held[idx],
                    gate=_gate(flight),
                    boarding_group=_group(held[idx]),
                    boarding_time=boarding,
                )
            )
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("Could not assign seats, please try again", 409, "conflict") from None
    except SQLAlchemyError:
        db.session.rollback()
        raise
    return [p for p in booking.boarding_passes if p.leg == leg]


def pass_dict(p: BoardingPass, names: list[str]) -> dict:
    return {
        "leg": p.leg,
        "passengerIndex": p.passenger_index,
        "passenger": names[p.passenger_index] if p.passenger_index < len(names) else "Traveller",
        "seat": p.seat_code,
        "gate": p.gate,
        "boardingGroup": p.boarding_group,
        "boardingTime": p.boarding_time.isoformat(),
    }
