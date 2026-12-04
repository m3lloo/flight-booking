"""Placing, paying for, and cancelling bookings. Each public function is one transaction."""
from __future__ import annotations

import json
import logging
import secrets
import string
from datetime import datetime, timedelta

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..catalogue import PENDING_HOLD_HOURS
from ..errors import ApiError
from ..extensions import db
from ..models import (
    Booking,
    BookingExtra,
    BookingPassenger,
    BookingSeat,
    Car,
    Flight,
    Hotel,
    PromoCode,
    Tour,
    User,
    utcnow,
)
from . import inventory, loyalty, payments, policy, pricing

log = logging.getLogger(__name__)
_ALPHABET = string.ascii_uppercase + string.digits


def _reference() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(8))


def _fail(exc: Exception):
    db.session.rollback()
    log.exception("Booking failed")
    raise ApiError("Could not complete the booking, please try again", 503, "unavailable") from exc


# ── Stock helpers ────────────────────────────────────────


def _claim_flight(offer: dict, passengers: int) -> Flight:
    """Hold seats on an inventory flight, or find/create the row for a live offer."""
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
        return flight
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
    return flight


def _claim_hotel(offer: dict, h: dict) -> Hotel:
    if offer["source"] == "inventory":
        hotel = db.session.get(Hotel, int(offer["dbId"]))
        if hotel is None:
            raise ApiError("That hotel is no longer available", 404, "not_found")
    else:
        hotel = db.session.query(Hotel).filter_by(name=offer["name"], city=offer["city"]).first()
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
    inventory.reserve(
        "hotel", hotel.id, hotel.rooms_available or 0, inventory.day_range(h["check_in"], h["nights"]), h["rooms"], hotel.name
    )
    return hotel


def _release_stock(booking: Booking) -> None:
    """Give back everything a booking held. Idempotent per call site: callers guard on status."""
    for flight in (booking.flight, booking.return_flight):
        if flight is not None and flight.source == "inventory":
            db.session.execute(
                update(Flight).where(Flight.id == flight.id).values(seats_available=Flight.seats_available + (booking.passengers or 1))
            )
    if booking.hotel is not None:
        inventory.release("hotel", booking.hotel.id, policy.stay_dates(booking), booking.rooms or 1)
    if booking.car is not None:
        inventory.release("car", booking.car.id, policy.stay_dates(booking), 1)
    if booking.tour is not None:
        inventory.release("tour", booking.tour.id, policy.stay_dates(booking), booking.passengers or 1)
    for s in list(booking.seats):
        db.session.delete(s)
    for bp in list(booking.boarding_passes):
        db.session.delete(bp)


# ── Place an order ───────────────────────────────────────


def expire_pending() -> int:
    """Release stock held by unpaid bookings past their deadline."""
    due = (
        db.session.query(Booking)
        .filter(Booking.status == "pending", Booking.payment_due.isnot(None), Booking.payment_due < utcnow())
        .with_for_update(skip_locked=True)
        .limit(200)
        .all()
    )
    for b in due:
        _release_stock(b)
        loyalty.reverse_for_cancellation(b)
        b.status, b.payment_status, b.cancelled_at = "expired", "unpaid", utcnow()
        b.cancel_reason = "Payment was not received in time"
    if due:
        db.session.commit()
    return len(due)


def _primary_dates(cart: pricing.Cart) -> tuple:
    if cart.hotel:
        return cart.hotel["check_in"], cart.hotel["check_out"]
    if cart.car:
        return cart.car["pickup"], cart.car["dropoff"]
    if cart.tour:
        return cart.tour["day"], None
    return None, None


def _headcount(cart: pricing.Cart) -> int:
    return cart.travellers if not cart.car else 1


def place_order(cart: pricing.Cart, guest: dict, payment: dict | None, user: User | None) -> Booking:
    checked = payments.validate(payment)
    expire_pending()
    q = pricing.quote(cart, user_id=user.id if user else None, email=guest["email"])

    try:
        flight = ret_flight = hotel = car = tour = None
        if cart.flight:
            flight = _claim_flight(cart.flight["out"], cart.flight["passengers"])
            if cart.flight["ret"]:
                ret_flight = _claim_flight(cart.flight["ret"], cart.flight["passengers"])
        if cart.hotel:
            hotel = _claim_hotel(cart.hotel["offer"], cart.hotel)
        if cart.car:
            c = cart.car
            car = db.session.get(Car, int(c["offer"]["dbId"]))
            inventory.reserve("car", car.id, car.units_available, inventory.day_range(c["pickup"], c["days"]), 1, car.name)
        if cart.tour:
            t = cart.tour
            tour = db.session.get(Tour, int(t["offer"]["dbId"]))
            inventory.reserve("tour", tour.id, tour.daily_capacity, [t["day"]], t["participants"], tour.name)

        if q["promo"]:
            claimed = db.session.execute(
                update(PromoCode)
                .where(
                    PromoCode.code == q["promo"]["code"],
                    (PromoCode.max_uses.is_(None)) | (PromoCode.used_count < PromoCode.max_uses),
                )
                .values(used_count=PromoCode.used_count + 1)
            )
            if claimed.rowcount != 1:
                raise ApiError("That code has been fully used", fields={"promoCode": "used"})

        start, end = _primary_dates(cart)
        room_type = cart.hotel["room_type"] if cart.hotel else None
        pay_now = payment_will_settle(checked, q["total"])
        booking = _insert_booking(
            lambda ref: Booking(
                reference=ref,
                booking_type=cart.booking_type,
                user_id=user.id if user else None,
                flight_id=flight.id if flight else None,
                return_flight_id=ret_flight.id if ret_flight else None,
                hotel_id=hotel.id if hotel else None,
                car_id=car.id if car else None,
                tour_id=tour.id if tour else None,
                guest_name=guest["name"],
                guest_email=guest["email"],
                guest_phone=guest["phone"],
                passengers=_headcount(cart),
                rooms=cart.hotel["rooms"] if cart.hotel else 1,
                room_type=room_type,
                check_in=start,
                check_out=end,
                currency=q["currency"],
                subtotal=q["subtotal"],
                discount_total=q["discount"],
                promo_code=q["promo"]["code"] if q["promo"] else None,
                points_redeemed=q["pointsRedeemed"],
                points_value=q["pointsValue"],
                total_price=q["total"],
                price_lines=json.dumps(q["lines"]),
                status="confirmed" if pay_now else "pending",
                payment_status="paid" if pay_now else "pending",
                payment_due=None if pay_now else utcnow() + timedelta(hours=PENDING_HOLD_HOURS),
            )
        )
        _attach_details(booking, cart, q, flight, ret_flight)
        if user and q["pointsRedeemed"]:
            loyalty.redeem(user.id, booking, q["pointsRedeemed"])
        result = payments.charge(checked, q["total"])
        payments.record(booking, result, q["total"])
        if pay_now:
            loyalty.award(booking)
        db.session.commit()
        return booking
    except ApiError:
        db.session.rollback()
        raise
    except (SQLAlchemyError, KeyError, ValueError, TypeError) as exc:
        _fail(exc)


def payment_will_settle(checked: dict, total: float) -> bool:
    return checked["method"] != "later" or total <= 0


def _insert_booking(build) -> Booking:
    for _ in range(5):
        booking = build(_reference())
        try:
            with db.session.begin_nested():
                db.session.add(booking)
            return booking
        except IntegrityError:
            log.warning("Booking reference collision; retrying")
    raise ApiError("Could not complete the booking, please try again", 503, "unavailable")


def _attach_details(booking: Booking, cart: pricing.Cart, q: dict, flight, ret_flight) -> None:
    if cart.flight:
        for t in cart.flight["travellers"]:
            booking.travellers.append(BookingPassenger(**t))
        flights = {"out": flight, "ret": ret_flight}
        for s in cart.flight["seats"]:
            row = BookingSeat(
                flight_id=flights[s["leg"]].id,
                passenger_index=s["passengerIndex"],
                leg=s["leg"],
                seat_code=s["seat"],
                price=s["price"],
            )
            try:
                with db.session.begin_nested():
                    booking.seats.append(row)
                    db.session.flush()
            except IntegrityError:
                raise ApiError(f"Seat {s['seat']} was just taken. Pick another.", 409, "seat_taken") from None
    for line in q["lines"]:
        if line["kind"] not in ("extra", "seat"):
            continue
        booking.extras.append(
            BookingExtra(
                addon_id=line.get("addonId"),
                code=line["code"],
                category=line["category"],
                name=line["label"],
                quantity=int(line["quantity"]),
                unit_price=line["unitPrice"],
                total_price=line["amount"],
                passenger_index=line.get("passengerIndex"),
                leg=line.get("leg"),
                details=json.dumps(line.get("details") or {}),
            )
        )


# ── Pay later ────────────────────────────────────────────


def pay_pending(booking: Booking, payment: dict | None) -> Booking:
    db.session.refresh(booking, with_for_update=True)  # one payer at a time
    if booking.status != "pending":
        raise ApiError("This booking does not need a payment", 409, "conflict")
    if booking.payment_due and booking.payment_due < utcnow():
        raise ApiError("The payment window for this booking has closed", 410, "expired")
    checked = payments.validate(payment)
    if checked["method"] == "later":
        raise ApiError("Choose how you want to pay", fields={"paymentMethod": "invalid"})
    try:
        result = payments.charge(checked, booking.total_price)
        payments.record(booking, result, booking.total_price)
        for p in booking.payments:
            if p.status == "pending" and p is not booking.payments[-1]:
                p.status = "failed"
        booking.status, booking.payment_status, booking.payment_due = "confirmed", "paid", None
        loyalty.award(booking)
        db.session.commit()
        return booking
    except ApiError:
        db.session.rollback()
        raise
    except SQLAlchemyError as exc:
        _fail(exc)


# ── Cancel ───────────────────────────────────────────────


def cancel(booking: Booking, *, reason: str = "Cancelled by the traveller", refund_percent: float | None = None) -> dict:
    """Cancel, give stock back and refund. ``refund_percent`` (0-100) lets staff override the policy."""
    db.session.refresh(booking, with_for_update=True)  # a second cancel waits, then sees it closed
    quote = policy.refund_quote(booking)
    if not quote["allowed"]:
        db.session.rollback()
        raise ApiError(quote["reason"], 409, "not_cancellable")
    cash = policy.paid_cash(booking)
    if refund_percent is not None:
        refund = round(cash * max(0.0, min(100.0, refund_percent)) / 100, 2)
    else:
        refund = quote["amount"]
    try:
        _release_stock(booking)
        loyalty.reverse_for_cancellation(booking)
        done = payments.refund(booking, refund) if cash > 0 else 0.0
        was_paid = cash > 0
        booking.status = "cancelled"
        booking.cancelled_at = utcnow()
        booking.cancel_reason = reason[:200]
        booking.refund_amount = done
        if not was_paid:
            booking.payment_status = "unpaid"
        else:
            booking.payment_status = "refunded" if done >= cash else ("partially_refunded" if done > 0 else "paid")
        db.session.commit()
    except SQLAlchemyError as exc:
        _fail(exc)
    return {"refund": done, "policy": quote}


# ── Ownership ────────────────────────────────────────────


def claim(booking: Booking, user: User) -> None:
    """Attach a booking to an account, unless another account already holds it."""
    if booking.user_id and booking.user_id != user.id:
        raise ApiError("That booking belongs to another account", 409, "conflict")
    if booking.user_id != user.id:
        booking.user_id = user.id
        db.session.commit()
