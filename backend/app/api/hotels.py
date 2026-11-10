from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from ..errors import ApiError
from ..extensions import db
from ..models import Hotel
from ..services import bookings, cache
from ..services.amadeus import AmadeusError, map_hotel_offers
from ..validation import IATA, guest_details, json_body, parse_date, parse_int
from ._shared import (
    amadeus_client,
    amadeus_configured,
    enforce_rate_limit,
    find_offer,
    remember_booking,
)

bp = Blueprint("hotels", __name__, url_prefix="/api/hotels")


def _inventory(city: str, currency: str) -> list[dict]:
    query = db.session.query(Hotel).filter(Hotel.source == "inventory", Hotel.rooms_available >= 1)
    if city:
        pattern = "%" + city.replace("%", "").replace("_", "") + "%"
        query = query.filter(Hotel.city.ilike(pattern))
    return [
        {
            **h.to_dict(),
            "id": f"i{h.id}",
            "dbId": h.id,
            "kind": "hotel",
            "source": "inventory",
            "pricePerNight": h.price_per_night,
            "currency": currency,
            "description": h.description or "",
            "amenities": h.amenity_list(),
            "roomsAvailable": h.rooms_available,
        }
        for h in query.order_by(Hotel.price_per_night).limit(60)
    ]


@bp.get("/search")
def search():
    enforce_rate_limit("search")
    city = (request.args.get("city") or "").strip()[:100]
    if not city:
        raise ApiError("Enter a destination", fields={"city": "required"})
    check_in = parse_date(request.args.get("checkIn"), "checkIn")
    check_out = parse_date(request.args.get("checkOut"), "checkOut")
    if check_out <= check_in:
        raise ApiError("Check-out must be after check-in", fields={"checkOut": "order"})
    guests = parse_int(request.args.get("guests"), "guests", 1, 9, default=1)

    currency = current_app.config["AMADEUS_CURRENCY"]
    offers: list[dict] = []
    notice = None
    if amadeus_configured() and IATA.match(city.upper()):
        try:
            offers = map_hotel_offers(amadeus_client().search_hotels(city.upper()), currency)
        except AmadeusError:
            notice = "Live rates are unavailable right now."
    if not offers:
        offers = _inventory(city, currency)
        if offers and notice is None and not amadeus_configured():
            notice = "Live rates are not connected; showing sample stays."

    return jsonify(
        {
            "searchId": cache.save(offers),
            "offers": offers,
            "notice": notice,
            "query": {
                "city": city,
                "checkIn": check_in.isoformat(),
                "checkOut": check_out.isoformat(),
                "guests": guests,
                "nights": (check_out - check_in).days,
            },
        }
    )


@bp.post("/book")
def book():
    enforce_rate_limit("book", 10)
    data = json_body()
    guest = guest_details(data)
    guests = parse_int(data.get("guests"), "guests", 1, 9, default=1)
    check_in = parse_date(data.get("checkIn"), "checkIn")
    check_out = parse_date(data.get("checkOut"), "checkOut")
    offer = find_offer(data.get("searchId"), data.get("offerId"), "hotel")
    booking = bookings.book_hotel(offer, guest, guests, check_in, check_out)
    remember_booking(booking.reference)
    return jsonify(booking.to_dict()), 201
