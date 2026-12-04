"""Cancellation and refund rules, and the clock they run on.

Flight times are stored as local wall-clock values with no zone. ``local_now`` shifts UTC by
``LOCAL_UTC_OFFSET_HOURS`` (default +8, the Philippines) so those values compare sensibly.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

from flask import current_app

from ..models import Booking, loads, utcnow


def local_now() -> datetime:
    return utcnow() + timedelta(hours=current_app.config.get("LOCAL_UTC_OFFSET_HOURS", 8))


def _hours_until(moment: datetime) -> float:
    return (moment - local_now()).total_seconds() / 3600


def _components(booking: Booking) -> dict[str, float]:
    """Cash paid per component (flight, hotel, car, tour), spreading discounts evenly."""
    lines = loads(booking.price_lines, []) or []
    gross: dict[str, float] = {}
    for line in lines:
        if line.get("amount", 0) > 0 and line.get("component") in ("flight", "hotel", "car", "tour"):
            gross[line["component"]] = gross.get(line["component"], 0.0) + line["amount"]
    if not gross:  # bookings made before price lines were stored
        return {booking.booking_type if booking.booking_type != "bundle" else "flight": booking.total_price}
    scale = booking.total_price / sum(gross.values()) if sum(gross.values()) else 0.0
    return {k: v * scale for k, v in gross.items()}


def _start(booking: Booking, component: str) -> datetime | None:
    if component == "flight" and booking.flight:
        return booking.flight.departure_time
    if component == "hotel" and booking.check_in:
        return datetime.combine(booking.check_in, time(14, 0))
    if component == "car" and booking.check_in:
        return datetime.combine(booking.check_in, time(9, 0))
    if component == "tour" and booking.check_in:
        return datetime.combine(booking.check_in, time(8, 0))
    return None


def _share(booking: Booking, component: str, cash: float) -> tuple[float, str]:
    """(refund fraction of this component's cash, reason)."""
    start = _start(booking, component)
    if start is None:
        return 0.0, ""
    hours = _hours_until(start)
    if component == "flight":
        fresh = booking.created_at and (utcnow() - booking.created_at) < timedelta(hours=24)
        if fresh and hours >= 168:
            return 1.0, "Free cancellation within 24 hours of booking"
        if hours >= 72:
            return 0.8, "80% back, more than 3 days before departure"
        if hours >= 24:
            return 0.5, "50% back, 1 to 3 days before departure"
        return 0.0, "No refund within a day of departure"
    if component == "hotel":
        nights = max(1, (booking.check_out - booking.check_in).days) if booking.check_out else 1
        if hours >= 48:
            return 1.0, "Free cancellation until 2 days before check-in"
        return max(0.0, 1 - 1 / nights), "The first night is charged inside 2 days of check-in"
    if component == "car":
        days = max(1, (booking.check_out - booking.check_in).days) if booking.check_out else 1
        if hours >= 24:
            return 1.0, "Free cancellation until a day before pick-up"
        return max(0.0, 1 - 1 / days), "One day is charged inside a day of pick-up"
    if hours >= 24:
        return 1.0, "Free cancellation until a day before the tour"
    if hours >= 12:
        return 0.5, "50% back, 12 to 24 hours before the tour"
    return 0.0, "No refund within 12 hours of the tour"


def started(booking: Booking) -> bool:
    """True once the first service in the booking has begun."""
    starts = [s for c in _components(booking) if (s := _start(booking, c)) is not None]
    return bool(starts) and _hours_until(min(starts)) <= 0


def paid_cash(booking: Booking) -> float:
    return round(sum(p.amount - p.refunded_amount for p in booking.payments if p.status in ("paid", "partially_refunded")), 2)


def refund_quote(booking: Booking) -> dict:
    if booking.status not in ("pending", "confirmed"):
        return {"allowed": False, "amount": 0.0, "percent": 0, "fee": 0.0, "reason": "This booking is already closed"}
    if started(booking):
        return {"allowed": False, "amount": 0.0, "percent": 0, "fee": 0.0, "reason": "This trip has already started"}
    cash = paid_cash(booking)
    if cash <= 0:
        return {"allowed": True, "amount": 0.0, "percent": 0, "fee": 0.0, "reason": "Nothing has been paid yet"}
    parts = _components(booking)
    refund, reasons = 0.0, []
    for component, amount in parts.items():
        fraction, why = _share(booking, component, amount)
        refund += amount * fraction
        if why:
            reasons.append(why)
    refund = round(min(refund, cash), 2)
    return {
        "allowed": True,
        "amount": refund,
        "percent": round(refund / cash * 100) if cash else 0,
        "fee": round(cash - refund, 2),
        "reason": "; ".join(dict.fromkeys(reasons)),
    }


def stay_dates(booking: Booking) -> list[date]:
    if not booking.check_in or not booking.check_out:
        return [booking.check_in] if booking.check_in else []
    from .inventory import day_range

    return day_range(booking.check_in, (booking.check_out - booking.check_in).days)
