"""Unified checkout: quote a cart, then place it. Flights, stays, cars, tours and bundles."""
from __future__ import annotations

from flask import Blueprint, current_app, jsonify

from ..catalogue import (
    BUNDLE_DISCOUNT,
    FX_RATES,
    LOYALTY_TIERS,
    MAX_REDEEM_SHARE,
    PENDING_HOLD_HOURS,
    POINT_VALUE,
    POINTS_PER_PESOS,
    ROOM_TYPES,
)
from ..errors import ApiError
from ..extensions import db
from ..models import AddOn
from ..services import checkout, notify, payments, pricing, serialize
from ..validation import guest_details, json_body
from ._shared import current_user, enforce_rate_limit, remember_booking

bp = Blueprint("checkout", __name__, url_prefix="/api")


def place_from_payload(data: dict, cart_data: dict):
    """Validate, place, remember and email. Shared by /checkout and the one-product endpoints."""
    enforce_rate_limit("book", 10)
    guest = guest_details(data)
    cart = pricing.parse_cart(cart_data)
    booking = checkout.place_order(cart, guest, data.get("payment"), current_user())
    remember_booking(booking.reference)
    notify.confirmation(booking)
    return jsonify(serialize.booking_dict(booking)), 201


@bp.post("/checkout")
def place():
    data = json_body()
    return place_from_payload(data, data)


@bp.post("/checkout/quote")
def quote():
    enforce_rate_limit("quote", 120)
    data = json_body()
    cart = pricing.parse_cart(data)
    pricing.check_availability(cart)
    user = current_user()
    email = str(data.get("email") or (user.email if user else "")).strip().lower() or None
    return jsonify(pricing.quote(cart, user_id=user.id if user else None, email=email))


@bp.post("/promos/validate")
def validate_promo():
    enforce_rate_limit("promo", 30)
    data = json_body()
    code = str(data.get("code") or "").strip().upper()
    kind = str(data.get("type") or "flight")
    if kind not in ("flight", "hotel", "bundle", "car", "tour"):
        raise ApiError("Unknown booking type")
    try:
        core = float(data.get("amount") or 0)
    except (TypeError, ValueError):
        raise ApiError("Amount must be a number") from None
    email = str(data.get("email") or "").strip().lower() or None
    promo = pricing.check_promo(code, kind, core, email)
    return jsonify(
        {
            "code": promo.code,
            "description": promo.description,
            "discount": pricing.promo_amount(promo, core),
        }
    )


@bp.get("/addons")
def addons():
    rows = db.session.query(AddOn).filter(AddOn.active.is_(True)).order_by(AddOn.sort_order, AddOn.id).all()
    return jsonify({"addons": [a.to_dict() for a in rows]})


@bp.get("/meta")
def meta():
    cfg = current_app.config
    return jsonify(
        {
            "currency": "PHP",
            "fxRates": FX_RATES,
            "roomTypes": {
                k: {"name": v["name"], "capacity": v["capacity"], "multiplier": v["multiplier"], "blurb": v["blurb"]}
                for k, v in ROOM_TYPES.items()
            },
            "bundleDiscount": BUNDLE_DISCOUNT,
            "pointValue": POINT_VALUE,
            "pointsPerPesos": POINTS_PER_PESOS,
            "maxRedeemShare": MAX_REDEEM_SHARE,
            "pendingHoldHours": PENDING_HOLD_HOURS,
            "loyaltyTiers": [{"name": n, "points": p, "multiplier": m} for n, p, m in LOYALTY_TIERS],
            "payment": {
                "mode": cfg["PAYMENT_MODE"],
                "methods": list(payments.METHODS),
                "testCards": [
                    {"number": "4242 4242 4242 4242", "result": "Approved (Visa)"},
                    {"number": "5555 5555 5555 4444", "result": "Approved (Mastercard)"},
                    {"number": "4000 0000 0000 0002", "result": "Declined"},
                    {"number": "4000 0000 0000 9995", "result": "Insufficient funds"},
                ],
            },
            "checkIn": {"opensHours": 24, "closesHours": 1},
        }
    )
