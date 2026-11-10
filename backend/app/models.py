"""Database models."""
from __future__ import annotations

from datetime import datetime, timezone

from .extensions import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(db.Model):
    __tablename__ = "user"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(200), unique=True, nullable=False, index=True)
    name = db.Column(db.String(200), nullable=False, default="")
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self) -> dict:
        return {"id": self.id, "email": self.email, "name": self.name}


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
            "name": self.name,
            "city": self.city,
            "country": self.country,
            "stars": self.stars or 3,
        }


class Booking(db.Model):
    __tablename__ = "booking"

    id = db.Column(db.Integer, primary_key=True)
    reference = db.Column(db.String(10), unique=True, nullable=False)
    booking_type = db.Column(db.String(20), nullable=False)

    flight_id = db.Column(
        db.Integer, db.ForeignKey("flight.id", ondelete="RESTRICT"), nullable=True
    )
    hotel_id = db.Column(
        db.Integer, db.ForeignKey("hotel.id", ondelete="RESTRICT"), nullable=True
    )
    flight = db.relationship("Flight", backref=db.backref("bookings", lazy=True))
    hotel = db.relationship("Hotel", backref=db.backref("bookings", lazy=True))

    guest_name = db.Column(db.String(200), nullable=False)
    guest_email = db.Column(db.String(200), nullable=False)
    guest_phone = db.Column(db.String(30))
    passengers = db.Column(db.Integer, default=1)
    check_in = db.Column(db.Date)
    check_out = db.Column(db.Date)
    total_price = db.Column(db.Float, nullable=False)
    status = db.Column(db.String(20), default="confirmed")
    created_at = db.Column(db.DateTime, default=utcnow)

    __table_args__ = (
        db.CheckConstraint("booking_type IN ('flight','hotel')", name="ck_booking_type"),
        db.CheckConstraint(
            "(flight_id IS NOT NULL AND hotel_id IS NULL) OR "
            "(flight_id IS NULL AND hotel_id IS NOT NULL)",
            name="ck_booking_one_source",
        ),
    )

    def to_dict(self) -> dict:
        item = self.flight if self.booking_type == "flight" else self.hotel
        return {
            "reference": self.reference,
            "type": self.booking_type,
            "status": self.status,
            "guestName": self.guest_name,
            "guestEmail": self.guest_email,
            "guestPhone": self.guest_phone,
            "passengers": self.passengers,
            "checkIn": self.check_in.isoformat() if self.check_in else None,
            "checkOut": self.check_out.isoformat() if self.check_out else None,
            "totalPrice": self.total_price,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "item": item.to_dict() if item else None,
        }


class AmadeusCache(db.Model):
    """Short-lived storage for search results, used when Redis is absent."""

    __tablename__ = "amadeus_cache"

    id = db.Column(db.String(36), primary_key=True)
    payload = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)

    def is_expired(self) -> bool:
        return utcnow() >= self.expires_at
