"""Administration: dashboard numbers, bookings, and generic CRUD over the catalogue tables.

Resources are described once in ``RESOURCES``. ``GET /api/admin/schema`` hands the same
description to the front end, which renders every table and form from it.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from flask import Blueprint, jsonify, request
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError

from ..errors import ApiError
from ..extensions import db
from ..models import (
    AddOn,
    Booking,
    Car,
    EmailLog,
    Flight,
    Hotel,
    LoyaltyEntry,
    Payment,
    PromoCode,
    Review,
    Tour,
    User,
    utcnow,
)
from ..services import checkout, loyalty, notify, serialize
from ..validation import json_body, parse_int
from ._shared import require_admin

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@bp.before_request
def _guard():
    require_admin()


def _camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(p.capitalize() for p in rest)


def F(attr, type_="text", label=None, **kw) -> dict:
    return {"attr": attr, "key": _camel(attr), "type": type_, "label": label or attr.replace("_", " ").capitalize(), **kw}


CABINS = ["Economy", "Premium Economy", "Business", "First"]
KINDS_ALL = "flight,hotel,car,tour"

RESOURCES: dict[str, dict] = {
    "flights": {
        "model": Flight,
        "label": "Flights",
        "title": "flight_number",
        "search": ["flight_number", "airline", "origin", "destination"],
        "order": lambda: Flight.departure_time.desc(),
        "fields": [
            F("flight_number", required=True, maxLen=10, list=True, label="Flight no."),
            F("airline", required=True, maxLen=100, list=True),
            F("origin", required=True, maxLen=3, list=True, label="From (IATA)", upper=True),
            F("destination", required=True, maxLen=3, list=True, label="To (IATA)", upper=True),
            F("origin_city", maxLen=100, label="From city"),
            F("destination_city", maxLen=100, label="To city"),
            F("departure_time", "datetime", required=True, list=True),
            F("arrival_time", "datetime", required=True),
            F("price", "float", required=True, min=0, list=True, label="Fare (PHP)"),
            F("seats_available", "int", min=0, max=1000, list=True, label="Seats left"),
            F("flight_class", "select", options=CABINS, label="Cabin"),
        ],
    },
    "hotels": {
        "model": Hotel,
        "label": "Hotels",
        "title": "name",
        "search": ["name", "city", "country"],
        "order": lambda: Hotel.name,
        "fields": [
            F("name", required=True, maxLen=200, list=True),
            F("city", required=True, maxLen=100, list=True),
            F("country", required=True, maxLen=100, list=True),
            F("stars", "int", min=1, max=5, list=True),
            F("price_per_night", "float", required=True, min=0, list=True, label="Rate / night (PHP)"),
            F("rooms_available", "int", min=0, max=2000, list=True, label="Rooms per night"),
            F("amenities", "textarea", maxLen=1000, hint="Comma separated"),
            F("description", "textarea", maxLen=4000),
        ],
    },
    "cars": {
        "model": Car,
        "label": "Cars",
        "title": "name",
        "search": ["name", "city", "code"],
        "order": lambda: Car.city,
        "fields": [
            F("code", required=True, maxLen=60, unique=True, hint="Unique, e.g. car-cebu-vios"),
            F("name", required=True, maxLen=120, list=True),
            F("category", "select", options=["Economy", "Compact", "SUV", "Van", "Luxury"], list=True),
            F("city", required=True, maxLen=100, list=True),
            F("country", maxLen=100),
            F("seats", "int", min=1, max=20),
            F("bags", "int", min=0, max=20),
            F("transmission", "select", options=["Automatic", "Manual"]),
            F("fuel", "select", options=["Petrol", "Diesel", "Hybrid", "Electric"]),
            F("price_per_day", "float", required=True, min=0, list=True, label="Rate / day (PHP)"),
            F("units_available", "int", min=0, max=1000, list=True, label="Cars in fleet"),
            F("features", "textarea", maxLen=500, hint="Comma separated"),
            F("description", "textarea", maxLen=2000),
            F("active", "bool", list=True),
        ],
    },
    "tours": {
        "model": Tour,
        "label": "Tours",
        "title": "name",
        "search": ["name", "city", "code"],
        "order": lambda: Tour.city,
        "fields": [
            F("code", required=True, maxLen=60, unique=True, hint="Unique, e.g. tour-cebu-canyoneering"),
            F("name", required=True, maxLen=160, list=True),
            F("city", required=True, maxLen=100, list=True),
            F("country", maxLen=100),
            F("category", "select", options=["Culture", "Food", "Adventure", "Nature", "Water"], list=True),
            F("duration_hours", "float", min=0.5, max=72, label="Hours"),
            F("price_per_person", "float", required=True, min=0, list=True, label="Price / person (PHP)"),
            F("daily_capacity", "int", min=1, max=1000, list=True, label="Spots per day"),
            F("languages", maxLen=120),
            F("meeting_point", maxLen=200),
            F("highlights", "textarea", maxLen=500, hint="Comma separated"),
            F("description", "textarea", maxLen=2000),
            F("active", "bool", list=True),
        ],
    },
    "addons": {
        "model": AddOn,
        "label": "Add-ons",
        "title": "name",
        "search": ["name", "code", "category"],
        "order": lambda: AddOn.sort_order,
        "fields": [
            F("code", required=True, maxLen=40, unique=True, list=True),
            F("category", "select", options=["meal", "baggage", "comfort", "insurance", "transfer", "hotel", "car", "tour"], required=True, list=True),
            F("name", required=True, maxLen=120, list=True),
            F("description", "textarea", maxLen=1000),
            F("price", "float", required=True, min=0, list=True, label="Price (PHP)"),
            F("per", "select", options=["item", "traveller", "night", "guest_night", "day"], list=True, label="Charged per"),
            F("applies_to", maxLen=60, default=KINDS_ALL, hint="Comma separated: flight, hotel, car, tour"),
            F("max_qty", "int", min=1, max=20, label="Max quantity"),
            F("sort_order", "int", min=0, max=10000),
            F("active", "bool", list=True),
        ],
    },
    "promos": {
        "model": PromoCode,
        "label": "Promo codes",
        "title": "code",
        "search": ["code", "description"],
        "order": lambda: PromoCode.code,
        "fields": [
            F("code", required=True, maxLen=30, unique=True, list=True, upper=True),
            F("description", maxLen=200, list=True),
            F("kind", "select", options=["percent", "fixed"], required=True, list=True),
            F("value", "float", required=True, min=0.01, list=True),
            F("min_spend", "float", min=0, label="Minimum spend"),
            F("max_discount", "float", min=0, label="Max discount"),
            F("applies_to", maxLen=60, default=KINDS_ALL, hint="Comma separated: flight, hotel, car, tour, bundle"),
            F("valid_from", "date"),
            F("valid_until", "date"),
            F("max_uses", "int", min=1, label="Max uses (blank = unlimited)"),
            F("used_count", "int", readonly=True, list=True, label="Used"),
            F("per_email_limit", "int", min=1, max=100, label="Uses per email"),
            F("active", "bool", list=True),
        ],
    },
    "reviews": {
        "model": Review,
        "label": "Reviews",
        "title": "title",
        "search": ["title", "body", "author_name"],
        "order": lambda: Review.id.desc(),
        "can_create": False,
        "fields": [
            F("hotel_id", "int", readonly=True, list=True, label="Hotel #"),
            F("author_name", readonly=True, list=True, label="Author"),
            F("rating", "int", readonly=True, list=True),
            F("title", readonly=True, list=True),
            F("body", "textarea", readonly=True),
            F("status", "select", options=["published", "hidden"], list=True),
            F("created_at", "datetime", readonly=True),
        ],
    },
    "users": {
        "model": User,
        "label": "Users",
        "title": "email",
        "search": ["email", "name"],
        "order": lambda: User.id.desc(),
        "can_create": False,
        "can_delete": False,
        "fields": [
            F("email", readonly=True, list=True),
            F("name", readonly=True, list=True),
            F("role", "select", options=["user", "admin"], list=True),
            F("created_at", "datetime", readonly=True, list=True),
        ],
    },
}

DT = "%Y-%m-%dT%H:%M"


def _public_spec(res: dict) -> dict:
    return {
        "label": res["label"],
        "canCreate": res.get("can_create", True),
        "canDelete": res.get("can_delete", True),
        "fields": [{k: v for k, v in f.items() if k not in ("attr",)} | {"name": f["key"]} for f in res["fields"]],
    }


def _value(field: dict, raw):
    if raw is None:
        return None
    if field["type"] in ("datetime",):
        return raw.strftime(DT)
    if field["type"] == "date":
        return raw.isoformat()
    return raw


def _row(res: dict, obj) -> dict:
    out = {"id": obj.id}
    for f in res["fields"]:
        out[f["key"]] = _value(f, getattr(obj, f["attr"], None))
    out["_title"] = str(getattr(obj, res["title"], "") or f"#{obj.id}")
    return out


def _clean(field: dict, raw):
    """Validate one incoming value; returns the python value to store."""
    name, kind = field["key"], field["type"]
    blank = raw is None or (isinstance(raw, str) and not raw.strip())
    if blank:
        if field.get("required"):
            raise ApiError(f"{field['label']} is required", fields={name: "required"})
        if kind in ("int", "float", "datetime", "date"):
            return None
        if kind == "bool":
            return False
        return "" if kind in ("text", "textarea") else None
    try:
        if kind in ("text", "textarea"):
            text = str(raw).strip()
            if len(text) > field.get("maxLen", 4000):
                raise ValueError
            return text.upper() if field.get("upper") else text
        if kind == "int":
            n = int(float(raw))
            if "min" in field and n < field["min"] or "max" in field and n > field["max"]:
                raise ValueError
            return n
        if kind == "float":
            x = float(raw)
            if "min" in field and x < field["min"] or "max" in field and x > field["max"]:
                raise ValueError
            return x
        if kind == "bool":
            return bool(raw)
        if kind == "select":
            if raw not in field["options"]:
                raise ValueError
            return raw
        if kind == "datetime":
            return datetime.strptime(str(raw)[:16], DT)
        if kind == "date":
            return datetime.strptime(str(raw)[:10], "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise ApiError(f"Check {field['label'].lower()}", fields={name: "invalid"}) from None
    raise ApiError("Unsupported field")


def _apply(res: dict, obj, data: dict, *, partial: bool) -> None:
    """Set every editable field, collecting all problems so a form can show them at once."""
    problems: dict[str, str] = {}
    for f in res["fields"]:
        if f.get("readonly"):
            continue
        try:
            if f["key"] in data:
                setattr(obj, f["attr"], _clean(f, data[f["key"]]))
            elif not partial:
                if "default" in f:
                    setattr(obj, f["attr"], f["default"])
                elif f.get("required"):
                    raise ApiError(f"{f['label']} is required", fields={f["key"]: "required"})
        except ApiError as err:
            problems.update(err.fields or {f["key"]: "invalid"})
    if problems:
        raise ApiError("Check the highlighted fields", fields=problems)


def _resource(name: str) -> dict:
    res = RESOURCES.get(name)
    if res is None:
        raise ApiError("Unknown resource", 404, "not_found")
    return res


# ── Generic CRUD ─────────────────────────────────────────


@bp.get("/schema")
def schema():
    return jsonify({name: _public_spec(res) for name, res in RESOURCES.items()})


@bp.get("/<resource>")
def list_rows(resource: str):
    res = _resource(resource)
    model = res["model"]
    page = parse_int(request.args.get("page"), "page", 1, 10_000, default=1)
    size = parse_int(request.args.get("pageSize"), "pageSize", 5, 100, default=25)
    query = db.session.query(model)
    q = (request.args.get("q") or "").strip()[:80]
    if q:
        like = "%" + q.replace("%", "").replace("_", "") + "%"
        query = query.filter(or_(*[getattr(model, c).ilike(like) for c in res["search"]]))
    total = query.count()
    rows = query.order_by(res["order"]()).offset((page - 1) * size).limit(size).all()
    return jsonify({"items": [_row(res, r) for r in rows], "total": total, "page": page, "pageSize": size})


@bp.post("/<resource>")
def create_row(resource: str):
    res = _resource(resource)
    if not res.get("can_create", True):
        raise ApiError("This cannot be created here", 405, "method_not_allowed")
    obj = res["model"]()
    _apply(res, obj, json_body(), partial=False)
    db.session.add(obj)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("That code is already in use", 409, "conflict", fields={"code": "duplicate"}) from None
    return jsonify(_row(res, obj)), 201


@bp.put("/<resource>/<int:row_id>")
def update_row(resource: str, row_id: int):
    res = _resource(resource)
    obj = db.session.get(res["model"], row_id)
    if obj is None:
        raise ApiError("Not found", 404, "not_found")
    data = json_body()
    if resource == "users" and "role" in data:
        admin = require_admin()
        if obj.id == admin.id and data["role"] != "admin" and obj.role == "admin":
            raise ApiError("You cannot remove your own admin access", 409, "conflict")
    _apply(res, obj, data, partial=True)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("That code is already in use", 409, "conflict", fields={"code": "duplicate"}) from None
    return jsonify(_row(res, obj))


@bp.delete("/<resource>/<int:row_id>")
def delete_row(resource: str, row_id: int):
    res = _resource(resource)
    if not res.get("can_delete", True):
        raise ApiError("This cannot be deleted", 405, "method_not_allowed")
    obj = db.session.get(res["model"], row_id)
    if obj is None:
        raise ApiError("Not found", 404, "not_found")
    refs = {
        "flights": lambda: or_(Booking.flight_id == row_id, Booking.return_flight_id == row_id),
        "hotels": lambda: Booking.hotel_id == row_id,
        "cars": lambda: Booking.car_id == row_id,
        "tours": lambda: Booking.tour_id == row_id,
    }
    if resource in refs and db.session.query(Booking.id).filter(refs[resource]()).first():
        raise ApiError("It has bookings. Deactivate it or set its stock to 0 instead.", 409, "conflict")
    db.session.delete(obj)
    db.session.commit()
    return jsonify({"ok": True})


# ── Bookings ─────────────────────────────────────────────


@bp.get("/bookings")
def bookings():
    page = parse_int(request.args.get("page"), "page", 1, 10_000, default=1)
    size = parse_int(request.args.get("pageSize"), "pageSize", 5, 100, default=25)
    query = db.session.query(Booking)
    q = (request.args.get("q") or "").strip()[:80]
    if q:
        like = "%" + q.replace("%", "").replace("_", "") + "%"
        query = query.filter(or_(Booking.reference.ilike(like), Booking.guest_email.ilike(like), Booking.guest_name.ilike(like)))
    for param, column in (("status", Booking.status), ("type", Booking.booking_type), ("payment", Booking.payment_status)):
        if request.args.get(param):
            query = query.filter(column == request.args[param])
    total = query.count()
    rows = query.order_by(Booking.id.desc()).offset((page - 1) * size).limit(size).all()
    return jsonify(
        {
            "items": [serialize.booking_dict(b, detail=False) | {"id": b.id, "userId": b.user_id, "promoCode": b.promo_code} for b in rows],
            "total": total,
            "page": page,
            "pageSize": size,
        }
    )


@bp.get("/bookings/<reference>")
def booking(reference: str):
    b = db.session.query(Booking).filter_by(reference=reference.upper()).first()
    if b is None:
        raise ApiError("Booking not found", 404, "not_found")
    return jsonify(serialize.booking_dict(b))


@bp.post("/bookings/<reference>/cancel")
def cancel_booking(reference: str):
    b = db.session.query(Booking).filter_by(reference=reference.upper()).first()
    if b is None:
        raise ApiError("Booking not found", 404, "not_found")
    data = json_body() if request.get_data() else {}
    percent = data.get("refundPercent")
    if percent is not None:
        percent = float(parse_int(percent, "refundPercent", 0, 100))
    result = checkout.cancel(b, reason="Cancelled by staff", refund_percent=percent)
    notify.cancellation(b, result["refund"])
    return jsonify({"booking": serialize.booking_dict(b), "refund": result["refund"]})


@bp.post("/users/<int:user_id>/points")
def adjust_points(user_id: int):
    user = db.session.get(User, user_id)
    if user is None:
        raise ApiError("User not found", 404, "not_found")
    data = json_body()
    points = parse_int(data.get("points"), "points", -1_000_000, 1_000_000)
    if points == 0:
        raise ApiError("Enter a number of points", fields={"points": "required"})
    if points < 0 and -points > loyalty.balance(user.id):
        raise ApiError("That is more than the user's balance", 409, "conflict", fields={"points": "balance"})
    note = str(data.get("note") or "Adjusted by staff")[:200]
    db.session.add(LoyaltyEntry(user_id=user.id, points=points, kind="adjust" if points < 0 else "bonus", note=note))
    db.session.commit()
    return jsonify(loyalty.summary(user.id, history=5))


# ── Dashboard ────────────────────────────────────────────


def _day_key(value) -> str:
    return str(value)[:10]


@bp.get("/stats")
def stats():
    days = parse_int(request.args.get("days"), "days", 1, 365, default=30)
    now = utcnow()
    since = now - timedelta(days=days)
    settled = ("paid", "partially_refunded", "refunded")

    cash = (func.sum(Payment.amount - Payment.refunded_amount))
    revenue = float(
        db.session.query(func.coalesce(cash, 0)).filter(Payment.status.in_(settled), Payment.paid_at >= since).scalar()
    )
    by_day = dict(
        (_day_key(d), float(v or 0))
        for d, v in db.session.query(func.date(Payment.paid_at), cash)
        .filter(Payment.status.in_(settled), Payment.paid_at >= since)
        .group_by(func.date(Payment.paid_at))
        .all()
    )
    created_by_day = dict(
        (_day_key(d), int(n))
        for d, n in db.session.query(func.date(Booking.created_at), func.count(Booking.id))
        .filter(Booking.created_at >= since)
        .group_by(func.date(Booking.created_at))
        .all()
    )
    series = []
    for i in range(days):
        d = (since + timedelta(days=i + 1)).date().isoformat()
        series.append({"date": d, "revenue": round(by_day.get(d, 0.0), 2), "bookings": created_by_day.get(d, 0)})

    in_window = db.session.query(Booking).filter(Booking.created_at >= since)
    by_status = dict(in_window.with_entities(Booking.status, func.count(Booking.id)).group_by(Booking.status).all())
    by_type = [
        {"type": t, "count": int(n), "revenue": round(float(v or 0), 2)}
        for t, n, v in in_window.filter(Booking.status == "confirmed")
        .with_entities(Booking.booking_type, func.count(Booking.id), func.sum(Booking.total_price))
        .group_by(Booking.booking_type)
        .all()
    ]
    confirmed = int(by_status.get("confirmed", 0))
    routes = [
        {"label": f"{o} to {d}", "count": int(n)}
        for o, d, n in db.session.query(Flight.origin, Flight.destination, func.count(Booking.id))
        .join(Booking, Booking.flight_id == Flight.id)
        .filter(Booking.created_at >= since, Booking.status == "confirmed")
        .group_by(Flight.origin, Flight.destination)
        .order_by(func.count(Booking.id).desc())
        .limit(5)
        .all()
    ]
    hotels = [
        {"label": name, "count": int(n)}
        for name, n in db.session.query(Hotel.name, func.count(Booking.id))
        .join(Booking, Booking.hotel_id == Hotel.id)
        .filter(Booking.created_at >= since, Booking.status == "confirmed")
        .group_by(Hotel.name)
        .order_by(func.count(Booking.id).desc())
        .limit(5)
        .all()
    ]
    promos = [
        {"label": code, "count": int(n)}
        for code, n in in_window.filter(Booking.promo_code.isnot(None))
        .with_entities(Booking.promo_code, func.count(Booking.id))
        .group_by(Booking.promo_code)
        .order_by(func.count(Booking.id).desc())
        .limit(5)
        .all()
    ]
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return jsonify(
        {
            "days": days,
            "revenue": round(revenue, 2),
            "bookings": int(in_window.count()),
            "confirmed": confirmed,
            "cancelled": int(by_status.get("cancelled", 0)),
            "pending": int(by_status.get("pending", 0)),
            "averageOrder": round(sum(t["revenue"] for t in by_type) / confirmed, 2) if confirmed else 0,
            "refunded": round(
                float(db.session.query(func.coalesce(func.sum(Payment.refunded_amount), 0)).filter(Payment.refunded_at >= since).scalar()), 2
            ),
            "bookingsToday": int(db.session.query(func.count(Booking.id)).filter(Booking.created_at >= today).scalar()),
            "newUsers": int(db.session.query(func.count(User.id)).filter(User.created_at >= since).scalar()),
            "pointsOutstanding": int(db.session.query(func.coalesce(func.sum(LoyaltyEntry.points), 0)).scalar()),
            "emailFailures": int(
                db.session.query(func.count(EmailLog.id)).filter(EmailLog.status == "failed", EmailLog.created_at >= since).scalar()
            ),
            "series": series,
            "byType": by_type,
            "topRoutes": routes,
            "topHotels": hotels,
            "topPromos": promos,
        }
    )

