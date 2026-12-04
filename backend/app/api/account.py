"""Signed-in traveller: trips, loyalty points, saved searches and price alerts."""
from __future__ import annotations

import json

from flask import Blueprint, jsonify

from ..errors import ApiError
from ..extensions import db
from ..models import Booking, PriceAlert, SavedSearch
from ..services import alerts, checkout, loyalty, serialize
from ..validation import json_body, parse_int
from ._shared import enforce_rate_limit, require_user

bp = Blueprint("account", __name__, url_prefix="/api/account")

SEARCH_FIELDS = {
    "flight": ("origin", "destination", "date", "returnDate", "passengers", "cabin"),
    "hotel": ("city", "checkIn", "checkOut", "guests", "rooms"),
    "car": ("city", "pickupDate", "dropoffDate"),
    "tour": ("city", "date", "participants"),
}
LIMIT = 30


def _params(kind: str, raw) -> dict:
    if kind not in SEARCH_FIELDS:
        raise ApiError("Unknown search type", fields={"kind": "invalid"})
    raw = raw if isinstance(raw, dict) else {}
    params = {k: str(raw[k])[:100] for k in SEARCH_FIELDS[kind] if raw.get(k) not in (None, "")}
    if not params:
        raise ApiError("Nothing to save", fields={"params": "required"})
    return params


@bp.get("/trips")
def trips():
    user = require_user()
    checkout.expire_pending()
    rows = (
        db.session.query(Booking)
        .filter(Booking.user_id == user.id)
        .order_by(Booking.created_at.desc(), Booking.id.desc())
        .limit(50)
        .all()
    )
    return jsonify({"trips": [serialize.booking_dict(b) for b in rows]})


@bp.post("/claim")
def claim():
    """Attach a booking to this account, proven by its reference and email."""
    enforce_rate_limit("lookup", 20)
    user = require_user()
    data = json_body()
    ref = str(data.get("reference") or "").strip().upper()
    email = str(data.get("email") or "").strip().lower()
    booking = Booking.query.filter_by(reference=ref).first() if ref and email else None
    if booking is None or booking.guest_email != email:
        raise ApiError("No booking matches that reference and email", 404, "not_found")
    checkout.claim(booking, user)
    return jsonify(serialize.booking_dict(booking, detail=False))


@bp.get("/loyalty")
def loyalty_summary():
    return jsonify(loyalty.summary(require_user().id))


# ── Saved searches ───────────────────────────────────────


@bp.get("/searches")
def list_searches():
    user = require_user()
    rows = db.session.query(SavedSearch).filter_by(user_id=user.id).order_by(SavedSearch.id.desc()).all()
    return jsonify({"searches": [r.to_dict() for r in rows]})


@bp.post("/searches")
def save_search():
    user = require_user()
    data = json_body()
    kind = str(data.get("kind") or "")
    params = _params(kind, data.get("params"))
    if db.session.query(SavedSearch).filter_by(user_id=user.id).count() >= LIMIT:
        raise ApiError(f"You can save up to {LIMIT} searches", 409, "limit")
    label = str(data.get("label") or "").strip()[:120] or kind.capitalize() + " search"
    row = SavedSearch(user_id=user.id, kind=kind, label=label, params=json.dumps(params))
    db.session.add(row)
    db.session.commit()
    return jsonify(row.to_dict()), 201


@bp.delete("/searches/<int:search_id>")
def delete_search(search_id: int):
    user = require_user()
    row = db.session.query(SavedSearch).filter_by(id=search_id, user_id=user.id).first()
    if row is None:
        raise ApiError("Saved search not found", 404, "not_found")
    db.session.delete(row)
    db.session.commit()
    return jsonify({"ok": True})


# ── Price alerts ─────────────────────────────────────────


@bp.get("/alerts")
def list_alerts():
    user = require_user()
    rows = db.session.query(PriceAlert).filter_by(user_id=user.id).order_by(PriceAlert.id.desc()).all()
    return jsonify({"alerts": [r.to_dict() for r in rows]})


@bp.post("/alerts")
def create_alert():
    user = require_user()
    data = json_body()
    kind = str(data.get("kind") or "")
    if kind not in ("flight", "hotel"):
        raise ApiError("Alerts work for flights and stays", fields={"kind": "invalid"})
    params = _params(kind, data.get("params"))
    try:
        target = float(data.get("targetPrice"))
    except (TypeError, ValueError):
        raise ApiError("Enter the price you want to pay", fields={"targetPrice": "invalid"}) from None
    if not 1 <= target <= 10_000_000:
        raise ApiError("Enter the price you want to pay", fields={"targetPrice": "range"})
    if db.session.query(PriceAlert).filter_by(user_id=user.id, active=True).count() >= LIMIT:
        raise ApiError(f"You can keep up to {LIMIT} active alerts", 409, "limit")
    label = str(data.get("label") or "").strip()[:120] or kind.capitalize() + " alert"
    row = PriceAlert(user_id=user.id, kind=kind, label=label, params=json.dumps(params), target_price=round(target, 2))
    db.session.add(row)
    db.session.commit()
    alerts.check_one(row)
    return jsonify(row.to_dict()), 201


@bp.post("/alerts/<int:alert_id>/check")
def check_alert(alert_id: int):
    enforce_rate_limit("alerts", 10)
    user = require_user()
    row = db.session.query(PriceAlert).filter_by(id=alert_id, user_id=user.id).first()
    if row is None:
        raise ApiError("Alert not found", 404, "not_found")
    result = alerts.check_one(row)
    return jsonify({"alert": row.to_dict(), **result})


@bp.patch("/alerts/<int:alert_id>")
def update_alert(alert_id: int):
    user = require_user()
    row = db.session.query(PriceAlert).filter_by(id=alert_id, user_id=user.id).first()
    if row is None:
        raise ApiError("Alert not found", 404, "not_found")
    data = json_body()
    if "active" in data:
        row.active = bool(data["active"])
    if "targetPrice" in data:
        row.target_price = float(parse_int(data["targetPrice"], "targetPrice", 1, 10_000_000))
        row.notified_at = None
    db.session.commit()
    return jsonify(row.to_dict())


@bp.delete("/alerts/<int:alert_id>")
def delete_alert(alert_id: int):
    user = require_user()
    row = db.session.query(PriceAlert).filter_by(id=alert_id, user_id=user.id).first()
    if row is None:
        raise ApiError("Alert not found", 404, "not_found")
    db.session.delete(row)
    db.session.commit()
    return jsonify({"ok": True})
