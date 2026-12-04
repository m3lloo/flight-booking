"""Database models.

Every table here has a matching, re-runnable definition in ``supabase_schema.txt``.
Keep the two in step: ``backend/tests/test_schema_file.py`` fails when they drift.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from .extensions import db

SCHEMA_VERSION = 2


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def loads(raw: str | None, default=None):
    try:
        return json.loads(raw) if raw else default
    except ValueError:
        return default


# ── Accounts ─────────────────────────────────────────────


class User(db.Model):
    __tablename__ = "user"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(200), unique=True, nullable=False, index=True)
    name = db.Column(db.String(200), nullable=False, default="")
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)
    role = db.Column(db.String(10), nullable=False, default="user", server_default="user")

    __table_args__ = (db.CheckConstraint("role IN ('user','admin')", name="ck_user_role"),)

    def to_dict(self, admin_emails: frozenset[str] = frozenset()) -> dict:
        return {
            "id": self.id,
            "email": self.email,
            "name": self.name,
            "isAdmin": self.is_admin(admin_emails),
        }

    def is_admin(self, admin_emails: frozenset[str] = frozenset()) -> bool:
        return self.role == "admin" or self.email.lower() in admin_emails


# ── Inventory ────────────────────────────────────────────


class Flight(db.Model):
    __tablename__ = "flight"

    id = db.Column(db.Integer, primary_key=True)
    flight_number = db.Column(db.String(10), nullable=False)
    airline = db.Column(db.String(100), nullable=False)
    origin = db.Column(db.String(3), nullable=False)
    destination = db.Column(db.String(3), nullable=False)
    origin_city = db.Column(db.String(100))
    destination_city = db.Column(db.String(100))
    departure_time = db.Column(db.DateTime, nullable=False)
    arrival_time = db.Column(db.DateTime, nullable=False)
    price = db.Column(db.Float, nullable=False)
    seats_available = db.Column(db.Integer, default=100)
    flight_class = db.Column(db.String(20), default="Economy")
    source = db.Column(db.String(12), nullable=False, default="inventory", server_default="inventory")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "flightNumber": self.flight_number,
            "airline": self.airline,
            "origin": self.origin,
            "destination": self.destination,
            "originCity": self.origin_city or self.origin,
            "destinationCity": self.destination_city or self.destination,
            "departureTime": self.departure_time.isoformat(),
            "arrivalTime": self.arrival_time.isoformat(),
            "cabin": self.flight_class or "Economy",
        }


class Hotel(db.Model):
    """``rooms_available`` is the number of rooms the hotel can sell on any one night."""

    __tablename__ = "hotel"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    country = db.Column(db.String(100), nullable=False)
    stars = db.Column(db.Integer, default=3)
    price_per_night = db.Column(db.Float, nullable=False)
    description = db.Column(db.Text)
    amenities = db.Column(db.Text)
    rooms_available = db.Column(db.Integer, default=20)
    image_placeholder = db.Column(db.String(50))
    source = db.Column(db.String(12), nullable=False, default="inventory", server_default="inventory")

    def amenity_list(self) -> list[str]:
        return [a.strip() for a in (self.amenities or "").split(",") if a.strip()]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "city": self.city,
            "country": self.country,
            "stars": self.stars or 3,
        }


class Car(db.Model):
    __tablename__ = "car"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(60), unique=True, nullable=False)
    name = db.Column(db.String(120), nullable=False)
    category = db.Column(db.String(20), nullable=False, default="Economy")
    city = db.Column(db.String(100), nullable=False)
    country = db.Column(db.String(100), nullable=False, default="")
    seats = db.Column(db.Integer, nullable=False, default=5)
    bags = db.Column(db.Integer, nullable=False, default=2)
    transmission = db.Column(db.String(12), nullable=False, default="Automatic")
    fuel = db.Column(db.String(12), nullable=False, default="Petrol")
    price_per_day = db.Column(db.Float, nullable=False)
    units_available = db.Column(db.Integer, nullable=False, default=5)
    features = db.Column(db.Text)
    description = db.Column(db.Text)
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    def feature_list(self) -> list[str]:
        return [a.strip() for a in (self.features or "").split(",") if a.strip()]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category,
            "city": self.city,
            "country": self.country,
            "seats": self.seats,
            "bags": self.bags,
            "transmission": self.transmission,
            "fuel": self.fuel,
        }


class Tour(db.Model):
    __tablename__ = "tour"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(60), unique=True, nullable=False)
    name = db.Column(db.String(160), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    country = db.Column(db.String(100), nullable=False, default="")
    category = db.Column(db.String(20), nullable=False, default="Culture")
    description = db.Column(db.Text)
    highlights = db.Column(db.Text)
    duration_hours = db.Column(db.Float, nullable=False, default=3)
    price_per_person = db.Column(db.Float, nullable=False)
    daily_capacity = db.Column(db.Integer, nullable=False, default=20)
    languages = db.Column(db.String(120), default="English")
    meeting_point = db.Column(db.String(200))
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    def highlight_list(self) -> list[str]:
        return [a.strip() for a in (self.highlights or "").split(",") if a.strip()]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "city": self.city,
            "country": self.country,
            "category": self.category,
            "durationHours": self.duration_hours,
            "meetingPoint": self.meeting_point,
        }


class InventoryDay(db.Model):
    """Units already sold per item per day: hotel nights, car days and tour dates."""

    __tablename__ = "inventory_day"

    kind = db.Column(db.String(10), primary_key=True)
    item_id = db.Column(db.Integer, primary_key=True)
    day = db.Column(db.Date, primary_key=True)
    booked = db.Column(db.Integer, nullable=False, default=0, server_default="0")

    __table_args__ = (
        db.CheckConstraint("booked >= 0", name="ck_inventory_day_booked"),
        db.Index("ix_inventory_day_lookup", "kind", "item_id", "day"),
    )


class AddOn(db.Model):
    """Catalogue of paid extras. Prices are only ever read from here, never from the client."""

    __tablename__ = "addon"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(40), unique=True, nullable=False)
    category = db.Column(db.String(20), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text)
    price = db.Column(db.Float, nullable=False, default=0)
    # item, traveller, night, guest_night or day: how the price multiplies.
    per = db.Column(db.String(12), nullable=False, default="item")
    applies_to = db.Column(db.String(60), nullable=False, default="flight,hotel,car,tour")
    max_qty = db.Column(db.Integer, nullable=False, default=1)
    sort_order = db.Column(db.Integer, nullable=False, default=100)
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    __table_args__ = (
        db.CheckConstraint("per IN ('item','traveller','night','guest_night','day')", name="ck_addon_per"),
        db.CheckConstraint("price >= 0", name="ck_addon_price"),
    )

    def applies(self) -> set[str]:
        return {p.strip() for p in (self.applies_to or "").split(",") if p.strip()}

    def to_dict(self) -> dict:
        return {
            "code": self.code,
            "category": self.category,
            "name": self.name,
            "description": self.description or "",
            "price": self.price,
            "per": self.per,
            "appliesTo": sorted(self.applies()),
            "maxQty": self.max_qty,
        }


class PromoCode(db.Model):
    __tablename__ = "promo_code"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(30), unique=True, nullable=False)
    description = db.Column(db.String(200), nullable=False, default="")
    kind = db.Column(db.String(8), nullable=False, default="percent")
    value = db.Column(db.Float, nullable=False)
    min_spend = db.Column(db.Float, nullable=False, default=0)
    max_discount = db.Column(db.Float)
    applies_to = db.Column(db.String(60), nullable=False, default="flight,hotel,car,tour")
    valid_from = db.Column(db.Date)
    valid_until = db.Column(db.Date)
    max_uses = db.Column(db.Integer)
    used_count = db.Column(db.Integer, nullable=False, default=0)
    per_email_limit = db.Column(db.Integer, nullable=False, default=1)
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())

    __table_args__ = (
        db.CheckConstraint("kind IN ('percent','fixed')", name="ck_promo_kind"),
        db.CheckConstraint("value > 0", name="ck_promo_value"),
    )

    def applies(self) -> set[str]:
        return {p.strip() for p in (self.applies_to or "").split(",") if p.strip()}


# ── Bookings ─────────────────────────────────────────────


class Booking(db.Model):
    __tablename__ = "booking"

    id = db.Column(db.Integer, primary_key=True)
    reference = db.Column(db.String(10), unique=True, nullable=False)
    booking_type = db.Column(db.String(20), nullable=False)

    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), index=True)
    flight_id = db.Column(db.Integer, db.ForeignKey("flight.id", ondelete="RESTRICT"), nullable=True)
    return_flight_id = db.Column(db.Integer, db.ForeignKey("flight.id", ondelete="RESTRICT"), nullable=True)
    hotel_id = db.Column(db.Integer, db.ForeignKey("hotel.id", ondelete="RESTRICT"), nullable=True)
    car_id = db.Column(db.Integer, db.ForeignKey("car.id", ondelete="RESTRICT"), nullable=True)
    tour_id = db.Column(db.Integer, db.ForeignKey("tour.id", ondelete="RESTRICT"), nullable=True)

    flight = db.relationship("Flight", foreign_keys=[flight_id], backref=db.backref("bookings", lazy=True))
    return_flight = db.relationship("Flight", foreign_keys=[return_flight_id])
    hotel = db.relationship("Hotel", backref=db.backref("bookings", lazy=True))
    car = db.relationship("Car", backref=db.backref("bookings", lazy=True))
    tour = db.relationship("Tour", backref=db.backref("bookings", lazy=True))
    user = db.relationship("User", backref=db.backref("bookings", lazy=True))

    guest_name = db.Column(db.String(200), nullable=False)
    guest_email = db.Column(db.String(200), nullable=False)
    guest_phone = db.Column(db.String(30))
    passengers = db.Column(db.Integer, default=1)
    rooms = db.Column(db.Integer, nullable=False, default=1, server_default="1")
    room_type = db.Column(db.String(20))
    check_in = db.Column(db.Date)
    check_out = db.Column(db.Date)

    currency = db.Column(db.String(3), nullable=False, default="PHP", server_default="PHP")
    subtotal = db.Column(db.Float)
    discount_total = db.Column(db.Float, nullable=False, default=0, server_default="0")
    promo_code = db.Column(db.String(30))
    points_redeemed = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    points_value = db.Column(db.Float, nullable=False, default=0, server_default="0")
    total_price = db.Column(db.Float, nullable=False)
    price_lines = db.Column(db.Text)

    status = db.Column(db.String(20), default="confirmed")
    payment_status = db.Column(db.String(20), nullable=False, default="paid", server_default="paid")
    payment_due = db.Column(db.DateTime)
    refund_amount = db.Column(db.Float, nullable=False, default=0, server_default="0")
    cancelled_at = db.Column(db.DateTime)
    cancel_reason = db.Column(db.String(200))
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    extras = db.relationship("BookingExtra", backref="booking", cascade="all, delete-orphan", order_by="BookingExtra.id")
    travellers = db.relationship(
        "BookingPassenger", backref="booking", cascade="all, delete-orphan", order_by="BookingPassenger.position"
    )
    seats = db.relationship("BookingSeat", backref="booking", cascade="all, delete-orphan")
    payments = db.relationship("Payment", backref="booking", cascade="all, delete-orphan", order_by="Payment.id")

    __table_args__ = (
        db.CheckConstraint("booking_type IN ('flight','hotel','bundle','car','tour')", name="ck_booking_type"),
        db.CheckConstraint(
            "(booking_type = 'flight' AND flight_id IS NOT NULL AND hotel_id IS NULL AND car_id IS NULL AND tour_id IS NULL) OR "
            "(booking_type = 'hotel' AND hotel_id IS NOT NULL AND flight_id IS NULL AND car_id IS NULL AND tour_id IS NULL) OR "
            "(booking_type = 'bundle' AND flight_id IS NOT NULL AND hotel_id IS NOT NULL AND car_id IS NULL AND tour_id IS NULL) OR "
            "(booking_type = 'car' AND car_id IS NOT NULL AND flight_id IS NULL AND hotel_id IS NULL AND tour_id IS NULL) OR "
            "(booking_type = 'tour' AND tour_id IS NOT NULL AND flight_id IS NULL AND hotel_id IS NULL AND car_id IS NULL)",
            name="ck_booking_sources",
        ),
        db.CheckConstraint("return_flight_id IS NULL OR flight_id IS NOT NULL", name="ck_booking_return"),
        db.CheckConstraint(
            "status IN ('pending','confirmed','cancelled','expired')", name="ck_booking_status"
        ),
        db.CheckConstraint(
            "payment_status IN ('unpaid','pending','paid','refunded','partially_refunded','failed')",
            name="ck_booking_payment_status",
        ),
    )

    # Detail serialisation lives in services/serialize.py, which also needs payment and seat data.


class BookingPassenger(db.Model):
    __tablename__ = "booking_passenger"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="CASCADE"), nullable=False, index=True)
    position = db.Column(db.Integer, nullable=False)
    full_name = db.Column(db.String(200), nullable=False)
    date_of_birth = db.Column(db.Date)
    passport_no = db.Column(db.String(30))
    nationality = db.Column(db.String(60))

    __table_args__ = (db.UniqueConstraint("booking_id", "position", name="uq_passenger_position"),)

    def to_dict(self) -> dict:
        return {
            "position": self.position,
            "fullName": self.full_name,
            "dateOfBirth": self.date_of_birth.isoformat() if self.date_of_birth else None,
            "passportNo": self.passport_no,
            "nationality": self.nationality,
        }


class BookingExtra(db.Model):
    """One priced line the traveller added: a meal, a bag, a seat, insurance, a transfer."""

    __tablename__ = "booking_extra"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="CASCADE"), nullable=False, index=True)
    addon_id = db.Column(db.Integer, db.ForeignKey("addon.id", ondelete="SET NULL"))
    code = db.Column(db.String(40), nullable=False)
    category = db.Column(db.String(20), nullable=False)
    name = db.Column(db.String(160), nullable=False)
    quantity = db.Column(db.Integer, nullable=False, default=1)
    unit_price = db.Column(db.Float, nullable=False, default=0)
    total_price = db.Column(db.Float, nullable=False, default=0)
    passenger_index = db.Column(db.Integer)
    leg = db.Column(db.String(3))
    details = db.Column(db.Text)

    def to_dict(self) -> dict:
        return {
            "code": self.code,
            "category": self.category,
            "name": self.name,
            "quantity": self.quantity,
            "unitPrice": self.unit_price,
            "totalPrice": self.total_price,
            "passengerIndex": self.passenger_index,
            "leg": self.leg,
            "details": loads(self.details, {}),
        }


class BookingSeat(db.Model):
    __tablename__ = "booking_seat"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="CASCADE"), nullable=False, index=True)
    flight_id = db.Column(db.Integer, db.ForeignKey("flight.id", ondelete="CASCADE"), nullable=False)
    passenger_index = db.Column(db.Integer, nullable=False, default=0)
    leg = db.Column(db.String(3), nullable=False, default="out")
    seat_code = db.Column(db.String(4), nullable=False)
    price = db.Column(db.Float, nullable=False, default=0)

    __table_args__ = (
        db.UniqueConstraint("flight_id", "seat_code", name="uq_seat_flight_code"),
        db.UniqueConstraint("booking_id", "flight_id", "passenger_index", name="uq_seat_passenger"),
    )


class BoardingPass(db.Model):
    __tablename__ = "boarding_pass"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="CASCADE"), nullable=False, index=True)
    flight_id = db.Column(db.Integer, db.ForeignKey("flight.id", ondelete="CASCADE"), nullable=False)
    passenger_index = db.Column(db.Integer, nullable=False)
    leg = db.Column(db.String(3), nullable=False, default="out")
    seat_code = db.Column(db.String(4), nullable=False)
    gate = db.Column(db.String(4), nullable=False)
    boarding_group = db.Column(db.Integer, nullable=False, default=3)
    boarding_time = db.Column(db.DateTime, nullable=False)
    issued_at = db.Column(db.DateTime, default=utcnow)

    booking = db.relationship("Booking", backref=db.backref("boarding_passes", cascade="all, delete-orphan"))

    __table_args__ = (
        db.UniqueConstraint("booking_id", "flight_id", "passenger_index", name="uq_boarding_passenger"),
    )


class Payment(db.Model):
    __tablename__ = "payment"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="CASCADE"), nullable=False, index=True)
    method = db.Column(db.String(12), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="pending")
    amount = db.Column(db.Float, nullable=False)
    currency = db.Column(db.String(3), nullable=False, default="PHP")
    provider = db.Column(db.String(12), nullable=False, default="sandbox")
    provider_ref = db.Column(db.String(40))
    card_brand = db.Column(db.String(12))
    card_last4 = db.Column(db.String(4))
    refunded_amount = db.Column(db.Float, nullable=False, default=0, server_default="0")
    created_at = db.Column(db.DateTime, default=utcnow)
    paid_at = db.Column(db.DateTime)
    refunded_at = db.Column(db.DateTime)

    __table_args__ = (
        db.CheckConstraint(
            "status IN ('pending','paid','failed','refunded','partially_refunded')", name="ck_payment_status"
        ),
    )

    def to_dict(self) -> dict:
        return {
            "method": self.method,
            "status": self.status,
            "amount": self.amount,
            "currency": self.currency,
            "cardBrand": self.card_brand,
            "cardLast4": self.card_last4,
            "providerRef": self.provider_ref,
            "refundedAmount": self.refunded_amount,
            "paidAt": self.paid_at.isoformat() if self.paid_at else None,
        }


# ── Account extras ───────────────────────────────────────


class LoyaltyEntry(db.Model):
    __tablename__ = "loyalty_entry"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="SET NULL"))
    points = db.Column(db.Integer, nullable=False)
    kind = db.Column(db.String(14), nullable=False)
    note = db.Column(db.String(200))
    created_at = db.Column(db.DateTime, default=utcnow)

    __table_args__ = (
        db.CheckConstraint(
            "kind IN ('earn','redeem','reverse_earn','refund_redeem','bonus','adjust')", name="ck_loyalty_kind"
        ),
    )

    def to_dict(self) -> dict:
        return {
            "points": self.points,
            "kind": self.kind,
            "note": self.note or "",
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class SavedSearch(db.Model):
    __tablename__ = "saved_search"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(8), nullable=False)
    label = db.Column(db.String(120), nullable=False)
    params = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    __table_args__ = (
        db.CheckConstraint("kind IN ('flight','hotel','car','tour')", name="ck_saved_search_kind"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "kind": self.kind,
            "label": self.label,
            "params": loads(self.params, {}),
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class PriceAlert(db.Model):
    __tablename__ = "price_alert"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(8), nullable=False)
    label = db.Column(db.String(120), nullable=False)
    params = db.Column(db.Text, nullable=False)
    target_price = db.Column(db.Float, nullable=False)
    last_price = db.Column(db.Float)
    last_checked_at = db.Column(db.DateTime)
    notified_at = db.Column(db.DateTime)
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    created_at = db.Column(db.DateTime, default=utcnow)

    __table_args__ = (
        db.CheckConstraint("kind IN ('flight','hotel')", name="ck_price_alert_kind"),
        db.CheckConstraint("target_price > 0", name="ck_price_alert_target"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "kind": self.kind,
            "label": self.label,
            "params": loads(self.params, {}),
            "targetPrice": self.target_price,
            "lastPrice": self.last_price,
            "lastCheckedAt": self.last_checked_at.isoformat() if self.last_checked_at else None,
            "notifiedAt": self.notified_at.isoformat() if self.notified_at else None,
            "active": bool(self.active),
        }


class Review(db.Model):
    __tablename__ = "review"

    id = db.Column(db.Integer, primary_key=True)
    hotel_id = db.Column(db.Integer, db.ForeignKey("hotel.id", ondelete="CASCADE"), nullable=False, index=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="SET NULL"), unique=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"))
    author_name = db.Column(db.String(80), nullable=False)
    rating = db.Column(db.Integer, nullable=False)
    title = db.Column(db.String(120), nullable=False, default="")
    body = db.Column(db.Text, nullable=False, default="")
    status = db.Column(db.String(10), nullable=False, default="published", server_default="published")
    created_at = db.Column(db.DateTime, default=utcnow)

    hotel = db.relationship("Hotel", backref=db.backref("reviews", lazy=True))

    __table_args__ = (
        db.CheckConstraint("rating BETWEEN 1 AND 5", name="ck_review_rating"),
        db.CheckConstraint("status IN ('published','hidden')", name="ck_review_status"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "author": self.author_name,
            "rating": self.rating,
            "title": self.title,
            "body": self.body,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class EmailLog(db.Model):
    __tablename__ = "email_log"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("booking.id", ondelete="SET NULL"), index=True)
    to_email = db.Column(db.String(200), nullable=False)
    subject = db.Column(db.String(200), nullable=False)
    kind = db.Column(db.String(20), nullable=False)
    status = db.Column(db.String(10), nullable=False)
    error = db.Column(db.String(300))
    created_at = db.Column(db.DateTime, default=utcnow)

    __table_args__ = (db.CheckConstraint("status IN ('sent','failed','skipped')", name="ck_email_status"),)


# ── Housekeeping ─────────────────────────────────────────


class AmadeusCache(db.Model):
    """Short-lived storage for search results, used when Redis is absent."""

    __tablename__ = "amadeus_cache"

    id = db.Column(db.String(36), primary_key=True)
    payload = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)

    def is_expired(self) -> bool:
        return utcnow() >= self.expires_at


class AppMeta(db.Model):
    """Key/value settings; ``schema_version`` lets /api/health detect an un-migrated database."""

    __tablename__ = "app_meta"

    key = db.Column(db.String(40), primary_key=True)
    value = db.Column(db.String(200), nullable=False)
