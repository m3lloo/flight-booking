from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..errors import ApiError
from ..services import cache, search
from ..validation import json_body, parse_date, parse_int
from ._shared import enforce_rate_limit
from .checkout import place_from_payload

bp = Blueprint("tours", __name__, url_prefix="/api/tours")


@bp.get("/search")
def search_tours():
    enforce_rate_limit("search")
    city = (request.args.get("city") or "").strip()[:100]
    if not city:
        raise ApiError("Enter a destination", fields={"city": "required"})
    day = parse_date(request.args.get("date"), "date")
    participants = parse_int(request.args.get("participants"), "participants", 1, 20, default=1)
    offers = search.search_tours(city, day, participants)
    return jsonify(
        {
            "searchId": cache.save(offers),
            "offers": offers,
            "notice": None,
            "query": {"city": city, "date": day.isoformat(), "participants": participants},
        }
    )


@bp.post("/book")
def book():
    data = json_body()
    cart = {
        "tour": {k: data.get(k) for k in ("searchId", "offerId", "date", "participants")},
        "extras": data.get("extras"),
        "promoCode": data.get("promoCode"),
        "redeemPoints": data.get("redeemPoints"),
    }
    return place_from_payload(data, cart)
