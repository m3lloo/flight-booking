from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..errors import ApiError
from ..services import cache, search
from ..validation import json_body, parse_date
from ._shared import enforce_rate_limit
from .checkout import place_from_payload

bp = Blueprint("cars", __name__, url_prefix="/api/cars")


@bp.get("/search")
def search_cars():
    enforce_rate_limit("search")
    city = (request.args.get("city") or "").strip()[:100]
    if not city:
        raise ApiError("Enter a pick-up city", fields={"city": "required"})
    pickup = parse_date(request.args.get("pickupDate"), "pickupDate")
    dropoff = parse_date(request.args.get("dropoffDate"), "dropoffDate")
    if dropoff < pickup:
        raise ApiError("Drop-off cannot be before pick-up", fields={"dropoffDate": "order"})
    offers = search.search_cars(city, pickup, dropoff)
    return jsonify(
        {
            "searchId": cache.save(offers),
            "offers": offers,
            "notice": None,
            "query": {
                "city": city,
                "pickupDate": pickup.isoformat(),
                "dropoffDate": dropoff.isoformat(),
                "days": max(1, (dropoff - pickup).days),
            },
        }
    )


@bp.post("/book")
def book():
    data = json_body()
    cart = {
        "car": {k: data.get(k) for k in ("searchId", "offerId", "pickupDate", "dropoffDate")},
        "extras": data.get("extras"),
        "promoCode": data.get("promoCode"),
        "redeemPoints": data.get("redeemPoints"),
    }
    return place_from_payload(data, cart)
