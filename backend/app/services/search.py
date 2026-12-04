"""Search across flights, stays, cars and tours. Used by the API and by price alerts."""
from __future__ import annotations

from datetime import date, datetime, timedelta

from flask import current_app
from sqlalchemy import func

from ..catalogue import ROOM_TYPES
from ..extensions import db
from ..models import Car, Flight, Hotel, Review, Tour
from . import inventory


def _like(text: str) -> str:
    return "%" + text.replace("%", "").replace("_", "") + "%"


# ── Flights ──────────────────────────────────────────────


def _flight_inventory(origin: str, destination: str, day: date, passengers: int, currency: str) -> list[dict]:
    start = datetime.combine(day, datetime.min.time())
    rows = (
        db.session.query(Flight)
        .filter(
            Flight.source == "inventory",
            Flight.origin == origin,
            Flight.destination == destination,
            Flight.departure_time >= start,
            Flight.departure_time < start + timedelta(days=1),
            Flight.seats_available >= passengers,
        )
        .order_by(Flight.departure_time)
        .all()
    )
    offers = []
    for f in rows:
        minutes = int((f.arrival_time - f.departure_time).total_seconds() // 60)
        offers.append(
            {
                **f.to_dict(),
                "id": f"i{f.id}",
                "dbId": f.id,
                "kind": "flight",
                "source": "inventory",
                "durationMinutes": minutes,
                "stops": 0,
                "price": f.price,
                "currency": currency,
                "seatsAvailable": f.seats_available,
            }
        )
    return offers


def search_flights(
    origin: str, destination: str, day: date, passengers: int, cabin: str, leg: str = "out"
) -> tuple[list[dict], str | None]:
    currency = current_app.config["CURRENCY"]
    offers = _flight_inventory(origin, destination, day, passengers, currency)
    prefix = "" if leg == "out" else "r"
    for o in offers:
        o["leg"] = leg
        o["id"] = f"{prefix}{o['id']}"
    return offers, None


# ── Stays ────────────────────────────────────────────────


def room_types(nightly: float) -> list[dict]:
    return [
        {
            "key": key,
            "name": spec["name"],
            "blurb": spec["blurb"],
            "capacity": spec["capacity"],
            "multiplier": spec["multiplier"],
            "pricePerNight": round(nightly * spec["multiplier"], 2),
        }
        for key, spec in ROOM_TYPES.items()
    ]


def ratings_for(hotel_ids: list[int]) -> dict[int, tuple[float, int]]:
    if not hotel_ids:
        return {}
    rows = (
        db.session.query(Review.hotel_id, func.avg(Review.rating), func.count(Review.id))
        .filter(Review.hotel_id.in_(hotel_ids), Review.status == "published")
        .group_by(Review.hotel_id)
        .all()
    )
    return {hid: (round(float(avg), 1), int(n)) for hid, avg, n in rows}


def _stay_nights(check_in: date, check_out: date) -> list[date]:
    return inventory.day_range(check_in, (check_out - check_in).days)


def _hotel_inventory(city: str, check_in: date, check_out: date, rooms: int, currency: str) -> list[dict]:
    query = db.session.query(Hotel).filter(Hotel.source == "inventory")
    if city:
        query = query.filter(Hotel.city.ilike(_like(city)))
    hotels = query.order_by(Hotel.price_per_night).limit(60).all()
    free = inventory.available(
        "hotel", [(h.id, h.rooms_available or 0) for h in hotels], _stay_nights(check_in, check_out)
    )
    rated = ratings_for([h.id for h in hotels])
    offers = []
    for h in hotels:
        left = free.get(h.id, 0)
        if left < rooms:
            continue
        rating, count = rated.get(h.id, (None, 0))
        offers.append(
            {
                **h.to_dict(),
                "id": f"i{h.id}",
                "dbId": h.id,
                "hotelId": h.id,
                "kind": "hotel",
                "source": "inventory",
                "pricePerNight": h.price_per_night,
                "currency": currency,
                "description": h.description or "",
                "amenities": h.amenity_list(),
                "roomsAvailable": left,
                "rating": rating,
                "reviewCount": count,
                "roomTypes": room_types(h.price_per_night),
            }
        )
    return offers


def search_hotels(city: str, check_in: date, check_out: date, guests: int, rooms: int = 1) -> tuple[list[dict], str | None]:
    currency = current_app.config["CURRENCY"]
    offers = _hotel_inventory(city, check_in, check_out, rooms, currency)
    return offers, None


# ── Cars ─────────────────────────────────────────────────


def search_cars(city: str, pickup: date, dropoff: date) -> list[dict]:
    currency = current_app.config["CURRENCY"]
    days = max(1, (dropoff - pickup).days)
    cars = (
        db.session.query(Car)
        .filter(Car.active.is_(True), Car.city.ilike(_like(city)))
        .order_by(Car.price_per_day)
        .limit(80)
        .all()
    )
    free = inventory.available("car", [(c.id, c.units_available) for c in cars], inventory.day_range(pickup, days))
    out = []
    for c in cars:
        if free.get(c.id, 0) < 1:
            continue
        out.append(
            {
                **c.to_dict(),
                "id": f"c{c.id}",
                "dbId": c.id,
                "kind": "car",
                "source": "inventory",
                "pricePerDay": c.price_per_day,
                "days": days,
                "total": round(c.price_per_day * days, 2),
                "currency": currency,
                "features": c.feature_list(),
                "description": c.description or "",
                "unitsLeft": free[c.id],
            }
        )
    return out


# ── Tours ────────────────────────────────────────────────


def search_tours(city: str, day: date, participants: int) -> list[dict]:
    currency = current_app.config["CURRENCY"]
    tours = (
        db.session.query(Tour)
        .filter(Tour.active.is_(True), Tour.city.ilike(_like(city)))
        .order_by(Tour.price_per_person)
        .limit(80)
        .all()
    )
    free = inventory.available("tour", [(t.id, t.daily_capacity) for t in tours], [day])
    out = []
    for t in tours:
        if free.get(t.id, 0) < participants:
            continue
        out.append(
            {
                **t.to_dict(),
                "id": f"t{t.id}",
                "dbId": t.id,
                "kind": "tour",
                "source": "inventory",
                "pricePerPerson": t.price_per_person,
                "participants": participants,
                "total": round(t.price_per_person * participants, 2),
                "currency": currency,
                "description": t.description or "",
                "highlights": t.highlight_list(),
                "languages": [x.strip() for x in (t.languages or "").split(",") if x.strip()],
                "spotsLeft": free[t.id],
            }
        )
    return out
