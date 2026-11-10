"""Booking transactions. Prices are always recomputed server-side."""
from __future__ import annotations

import logging
import secrets
import string
from datetime import date, datetime

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..errors import ApiError
from ..extensions import db
from ..models import Booking, Flight, Hotel

log = logging.getLogger(__name__)
_ALPHABET = string.ascii_uppercase + string.digits


def _reference() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(8))


def _insert_with_unique_reference(build) -> Booking:
    for _ in range(5):
        booking = build(_reference())
        try:
            with db.session.begin_nested():
                db.session.add(booking)
            return booking
        except IntegrityError:
            log.warning("Booking reference collision; retrying")
    raise ApiError("Could not complete the booking, please try again", 503, "unavailable")


def _fail(exc: Exception):
    db.session.rollback()
    log.exception("Booking failed")
    raise ApiError("Could not complete the booking, please try again", 503, "unavailable") from exc


def book_flight(offer: dict, guest: dict, passengers: int) -> Booking:
    try:
        if offer["source"] == "inventory":
            flight = db.session.get(Flight, int(offer["dbId"]))
            if flight is None:
                raise ApiError("That flight is no longer available", 404, "not_found")
            claimed = db.session.execute(
                update(Flight)
                .where(Flight.id == flight.id, Flight.seats_available >= passengers)
                .values(seats_available=Flight.seats_available - passengers)
            )
            if claimed.rowcount != 1:
                raise ApiError("Not enough seats left on this flight", 409, "sold_out")
            unit_price = flight.price
        else:
            departs = datetime.fromisoformat(offer["departureTime"])
            flight = (
                db.session.query(Flight)
                .filter_by(
                    flight_number=offer["flightNumber"],
                    origin=offer["origin"],
                    destination=offer["destination"],
                    departure_time=departs,
                )
                .first()
            )
            if flight is None:
                flight = Flight(
                    flight_number=offer["flightNumber"],
                    airline=offer["airline"],
                    origin=offer["origin"],
                    destination=offer["destination"],
                    origin_city=offer.get("originCity"),
                    destination_city=offer.get("destinationCity"),
                    departure_time=departs,
                    arrival_time=datetime.fromisoformat(offer["arrivalTime"]),
                    price=offer["price"],
                    seats_available=100,
                    flight_class=offer.get("cabin") or "Economy",
                    source="amadeus",
                )
                db.session.add(flight)
                db.session.flush()
            unit_price = float(offer["price"])

        booking = _insert_with_unique_reference(
            lambda ref: Booking(
                reference=ref,
                booking_type="flight",
                flight_id=flight.id,
                guest_name=guest["name"],
                guest_email=guest["email"],
                guest_phone=guest["phone"],
                passengers=passengers,
                total_price=round(unit_price * passengers, 2),
            )
        )
        db.session.commit()
        return booking
    except ApiError:
        db.session.rollback()
        raise
    except (SQLAlchemyError, KeyError, ValueError) as exc:
        _fail(exc)


def book_hotel(
    offer: dict, guest: dict, guests: int, check_in: date, check_out: date
) -> Booking:
    nights = (check_out - check_in).days
    if nights < 1:
        raise ApiError("Check-out must be after check-in", fields={"checkOut": "order"})
    try:
        if offer["source"] == "inventory":
            hotel = db.session.get(Hotel, int(offer["dbId"]))
            if hotel is None:
                raise ApiError("That hotel is no longer available", 404, "not_found")
            claimed = db.session.execute(
                update(Hotel)
                .where(Hotel.id == hotel.id, Hotel.rooms_available >= 1)
                .values(rooms_available=Hotel.rooms_available - 1)
            )
            if claimed.rowcount != 1:
                raise ApiError("No rooms left at this hotel", 409, "sold_out")
            nightly = hotel.price_per_night
        else:
            hotel = (
                db.session.query(Hotel)
                .filter_by(name=offer["name"], city=offer["city"])
                .first()
            )
            if hotel is None:
                hotel = Hotel(
                    name=offer["name"],
                    city=offer["city"] or "Unknown",
                    country=offer.get("country") or "",
                    stars=offer.get("stars") or 3,
                    price_per_night=offer["pricePerNight"],
                    description=offer.get("description") or "",
                    amenities=", ".join(offer.get("amenities") or []),
                    rooms_available=20,
                    source="amadeus",
                )
                db.session.add(hotel)
                db.session.flush()
            nightly = float(offer["pricePerNight"])

        booking = _insert_with_unique_reference(
            lambda ref: Booking(
                reference=ref,
                booking_type="hotel",
                hotel_id=hotel.id,
                guest_name=guest["name"],
                guest_email=guest["email"],
                guest_phone=guest["phone"],
                passengers=guests,
                check_in=check_in,
                check_out=check_out,
                total_price=round(nightly * nights, 2),
            )
        )
        db.session.commit()
        return booking
    except ApiError:
        db.session.rollback()
        raise
    except (SQLAlchemyError, KeyError, ValueError) as exc:
        _fail(exc)
