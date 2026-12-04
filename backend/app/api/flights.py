from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..errors import ApiError
from ..services import cache, search, seats
from ..validation import CABINS, json_body, parse_date, parse_iata, parse_int
from ._shared import enforce_rate_limit, find_offer
from .checkout import place_from_payload

bp = Blueprint("flights", __name__, url_prefix="/api/flights")


@bp.get("/search")
def search_flights():
    enforce_rate_limit("search")
    origin = parse_iata(request.args.get("origin"), "origin")
    destination = parse_iata(request.args.get("destination"), "destination")
    if origin == destination:
        raise ApiError("Origin and destination must differ", fields={"destination": "same"})
    day = parse_date(request.args.get("date"), "date")
    return_day = None
    if request.args.get("returnDate"):
        return_day = parse_date(request.args.get("returnDate"), "returnDate")
        if return_day < day:
            raise ApiError("The return cannot be before the departure", fields={"returnDate": "order"})
    passengers = parse_int(request.args.get("passengers"), "passengers", 1, 9, default=1)
    cabin = (request.args.get("cabin") or "ECONOMY").upper()
    if cabin not in CABINS:
        raise ApiError("Unknown cabin class", fields={"cabin": "invalid"})

    offers, notice = search.search_flights(origin, destination, day, passengers, cabin)
    return_offers = None
    if return_day:
        return_offers, back_notice = search.search_flights(destination, origin, return_day, passengers, cabin, leg="ret")
        notice = notice or back_notice

    search_id = cache.save(offers + (return_offers or []))
    return jsonify(
        {
            "searchId": search_id,
            "offers": offers,
            "returnOffers": return_offers,
            "notice": notice,
            "query": {
                "origin": origin,
                "destination": destination,
                "date": day.isoformat(),
                "returnDate": return_day.isoformat() if return_day else None,
                "passengers": passengers,
                "cabin": cabin,
            },
        }
    )


@bp.get("/seatmap")
def seatmap():
    enforce_rate_limit("seatmap", 60)
    offer = find_offer(request.args.get("searchId"), request.args.get("offerId"), "flight")
    return jsonify(seats.seat_map(offer))


@bp.post("/book")
def book():
    """One-flight booking: the original payload, plus optional returnOfferId, travellers, seats,
    extras, promoCode, redeemPoints and payment. /api/checkout is the general form."""
    data = json_body()
    cart = {
        "flight": {
            k: data.get(k)
            for k in ("searchId", "offerId", "returnOfferId", "passengers", "travellers", "seats")
        },
        "extras": data.get("extras"),
        "promoCode": data.get("promoCode"),
        "redeemPoints": data.get("redeemPoints"),
    }
    return place_from_payload(data, cart)
