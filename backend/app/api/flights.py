from __future__ import annotations

import logging
from datetime import datetime, timedelta

from flask import Blueprint, jsonify, request

from ..errors import ApiError
from ..extensions import db
from ..models import Flight
from ..services import bookings, cache
from ..services.amadeus import AmadeusError, map_flight_offers
from ..validation import CABINS, guest_details, json_body, parse_date, parse_iata, parse_int
from ._shared import (
    amadeus_client,
    amadeus_configured,
    enforce_rate_limit,
    find_offer,
    remember_booking,
)

log = logging.getLogger(__name__)
bp = Blueprint("flights", __name__, url_prefix="/api/flights")


def _inventory(origin: str, destination: str, day, passengers: int, currency: str) -> list[dict]:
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


@bp.get("/search")
def search():
    enforce_rate_limit("search")
    origin = parse_iata(request.args.get("origin"), "origin")
    destination = parse_iata(request.args.get("destination"), "destination")
    if origin == destination:
        raise ApiError("Origin and destination must differ", fields={"destination": "same"})
    day = parse_date(request.args.get("date"), "date")
    passengers = parse_int(request.args.get("passengers"), "passengers", 1, 9, default=1)
    cabin = (request.args.get("cabin") or "ECONOMY").upper()
    if cabin not in CABINS:
        raise ApiError("Unknown cabin class", fields={"cabin": "invalid"})

    from flask import current_app

    currency = current_app.config["AMADEUS_CURRENCY"]
    offers: list[dict] = []
    notice = None
    if amadeus_configured():
        try:
            raw = amadeus_client().search_flights(
                origin, destination, day.isoformat(), passengers, cabin
            )
            offers = map_flight_offers(raw, passengers, currency)
        except AmadeusError:
            notice = "Live fares are unavailable right now."
    else:
        notice = "Live fares are not connected; showing sample schedules."
    if not offers:
        offers = _inventory(origin, destination, day, passengers, currency)

    search_id = cache.save(offers)
    return jsonify(
        {
            "searchId": search_id,
            "offers": offers,
            "notice": notice,
            "query": {
                "origin": origin,
                "destination": destination,
                "date": day.isoformat(),
                "passengers": passengers,
                "cabin": cabin,
            },
        }
    )


@bp.post("/book")
def book():
    enforce_rate_limit("book", 10)
    data = json_body()
    guest = guest_details(data)
    passengers = parse_int(data.get("passengers"), "passengers", 1, 9, default=1)
    offer = find_offer(data.get("searchId"), data.get("offerId"), "flight")
    booking = bookings.book_flight(offer, guest, passengers)
    remember_booking(booking.reference)
    return jsonify(booking.to_dict()), 201
