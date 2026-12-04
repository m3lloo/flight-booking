from __future__ import annotations

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..errors import ApiError
from ..extensions import db
from ..models import Hotel, Review
from ..services import cache, search
from ..validation import json_body, parse_date, parse_int
from ._shared import enforce_rate_limit
from .checkout import place_from_payload

bp = Blueprint("hotels", __name__, url_prefix="/api/hotels")


@bp.get("/search")
def search_hotels():
    enforce_rate_limit("search")
    city = (request.args.get("city") or "").strip()[:100]
    if not city:
        raise ApiError("Enter a destination", fields={"city": "required"})
    check_in = parse_date(request.args.get("checkIn"), "checkIn")
    check_out = parse_date(request.args.get("checkOut"), "checkOut")
    if check_out <= check_in:
        raise ApiError("Check-out must be after check-in", fields={"checkOut": "order"})
    guests = parse_int(request.args.get("guests"), "guests", 1, 9, default=1)
    rooms = parse_int(request.args.get("rooms"), "rooms", 1, 5, default=1)

    offers, notice = search.search_hotels(city, check_in, check_out, guests, rooms)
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
                "rooms": rooms,
                "nights": (check_out - check_in).days,
            },
        }
    )


@bp.get("/<int:hotel_id>/reviews")
def reviews(hotel_id: int):
    hotel = db.session.get(Hotel, hotel_id)
    if hotel is None:
        raise ApiError("Hotel not found", 404, "not_found")
    limit = parse_int(request.args.get("limit"), "limit", 1, 50, default=20)
    rows = (
        db.session.query(Review)
        .filter_by(hotel_id=hotel_id, status="published")
        .order_by(Review.id.desc())
        .limit(limit)
        .all()
    )
    stats = (
        db.session.query(Review.rating, func.count(Review.id))
        .filter_by(hotel_id=hotel_id, status="published")
        .group_by(Review.rating)
        .all()
    )
    count = sum(n for _, n in stats)
    average = round(sum(r * n for r, n in stats) / count, 1) if count else None
    return jsonify(
        {
            "hotelId": hotel_id,
            "name": hotel.name,
            "rating": average,
            "count": count,
            "distribution": {str(r): next((n for s, n in stats if s == r), 0) for r in range(5, 0, -1)},
            "reviews": [r.to_dict() for r in rows],
        }
    )


@bp.post("/book")
def book():
    data = json_body()
    cart = {
        "hotel": {
            k: data.get(k)
            for k in ("searchId", "offerId", "guests", "checkIn", "checkOut", "rooms", "roomType")
        },
        "extras": data.get("extras"),
        "promoCode": data.get("promoCode"),
        "redeemPoints": data.get("redeemPoints"),
    }
    return place_from_payload(data, cart)
