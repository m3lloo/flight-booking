"""Turn a shopping cart from the client into a validated cart and a priced quote.

Nothing here writes to the database. The client says *what* it wants (offer ids, extra codes,
seat codes); every price comes from the server's own offers and catalogue.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime

from sqlalchemy import func

from ..catalogue import (
    BUNDLE_DISCOUNT,
    MAX_REDEEM_SHARE,
    MAX_TOTAL_DISCOUNT,
    POINT_VALUE,
    ROOM_TYPES,
)
from ..errors import ApiError
from ..extensions import db
from ..models import AddOn, Booking, Car, Flight, Hotel, PromoCode, Tour, utcnow
from ..validation import parse_date, parse_int
from . import cache, inventory, loyalty, seats

PASSENGER_CATEGORIES = {"meal", "baggage", "comfort"}
TRANSFER_KEYS = {"address": 200, "flightNumber": 12, "time": 40, "direction": 12}
PASSPORT = re.compile(r"^[A-Z0-9]{5,30}$")


@dataclass
class Cart:
    flight: dict | None = None  # out, ret, passengers, travellers, seats
    hotel: dict | None = None  # offer, check_in, check_out, nights, guests, rooms, room_type
    car: dict | None = None  # offer, pickup, dropoff, days
    tour: dict | None = None  # offer, day, participants
    extras: list[dict] = field(default_factory=list)
    promo_code: str | None = None
    redeem_points: int = 0

    @property
    def booking_type(self) -> str:
        if self.flight and self.hotel:
            return "bundle"
        for kind in ("flight", "hotel", "car", "tour"):
            if getattr(self, kind):
                return kind
        raise ApiError("Your cart is empty")

    @property
    def components(self) -> set[str]:
        return {k for k in ("flight", "hotel", "car", "tour") if getattr(self, k)}

    @property
    def travellers(self) -> int:
        if self.flight:
            return self.flight["passengers"]
        if self.hotel:
            return self.hotel["guests"]
        if self.tour:
            return self.tour["participants"]
        return 1


# ── Parsing ──────────────────────────────────────────────


def _offer(block: dict, id_key: str, kind: str, search_key: str = "searchId") -> dict:
    offers = cache.load(block.get(search_key))
    wanted = block.get(id_key)
    offer = next((o for o in offers or [] if o.get("id") == wanted), None)
    if offer is None or offer.get("kind") != kind:
        raise ApiError("These results have expired. Please search again.", 410, "offer_expired")
    return offer


def _parse_travellers(raw, count: int, flight_day: date) -> list[dict]:
    if raw in (None, []):
        return []
    if not isinstance(raw, list) or len(raw) != count:
        raise ApiError(f"Enter details for all {count} travellers", fields={"travellers": "count"})
    out, problems = [], {}
    for i, t in enumerate(raw):
        t = t if isinstance(t, dict) else {}
        name = str(t.get("fullName") or "").strip()
        if not 2 <= len(name) <= 200:
            problems[f"traveller{i}.fullName"] = "Enter the name as it appears on the passport"
        dob = None
        if t.get("dateOfBirth"):
            try:
                dob = datetime.strptime(str(t["dateOfBirth"]), "%Y-%m-%d").date()
                if dob > flight_day or dob.year < 1900:
                    raise ValueError
            except ValueError:
                problems[f"traveller{i}.dateOfBirth"] = "Enter a valid date of birth"
        passport = str(t.get("passportNo") or "").strip().upper().replace(" ", "")
        if passport and not PASSPORT.match(passport):
            problems[f"traveller{i}.passportNo"] = "Passport numbers use 5 to 30 letters and digits"
        out.append(
            {
                "position": i,
                "full_name": name,
                "date_of_birth": dob,
                "passport_no": passport or None,
                "nationality": (str(t.get("nationality") or "").strip()[:60] or None),
            }
        )
    if problems:
        raise ApiError("Check the highlighted traveller details", fields=problems)
    return out


def _parse_flight(block: dict) -> dict:
    out = _offer(block, "offerId", "flight")
    ret_id = block.get("returnOfferId")
    ret = _offer(block, "returnOfferId", "flight") if ret_id else None
    passengers = parse_int(block.get("passengers"), "passengers", 1, 9, default=1)
    if ret is not None:
        if (ret["origin"], ret["destination"]) != (out["destination"], out["origin"]):
            raise ApiError("The return flight must fly the same route back", fields={"returnOfferId": "route"})
        if ret["departureTime"] <= out["arrivalTime"]:
            raise ApiError("The return flight must leave after you arrive", fields={"returnOfferId": "order"})
    flight_day = datetime.fromisoformat(out["departureTime"]).date()
    travellers = _parse_travellers(block.get("travellers"), passengers, flight_day)

    chosen: list[dict] = []
    seen: set[tuple[str, int]] = set()
    taken_codes: dict[str, set[str]] = {"out": set(), "ret": set()}
    for s in block.get("seats") or []:
        s = s if isinstance(s, dict) else {}
        leg = s.get("leg", "out")
        if leg not in ("out", "ret") or (leg == "ret" and ret is None):
            raise ApiError("That seat does not belong to a flight in your booking", fields={"seat": "leg"})
        idx = parse_int(s.get("passengerIndex"), "passengerIndex", 0, passengers - 1)
        code = str(s.get("seat") or "").strip().upper()
        if (leg, idx) in seen:
            raise ApiError("Choose one seat per traveller per flight", fields={"seat": "duplicate"})
        if code in taken_codes[leg]:
            raise ApiError(f"Seat {code} is picked twice", fields={"seat": "duplicate"})
        seen.add((leg, idx))
        taken_codes[leg].add(code)
        fee = seats.check_choice(out if leg == "out" else ret, code)
        chosen.append({"leg": leg, "passengerIndex": idx, "seat": code, "price": fee})
    return {"out": out, "ret": ret, "passengers": passengers, "travellers": travellers, "seats": chosen}


def _parse_hotel(block: dict) -> dict:
    offer = _offer(block, "offerId", "hotel")
    check_in = parse_date(block.get("checkIn"), "checkIn")
    check_out = parse_date(block.get("checkOut"), "checkOut")
    nights = (check_out - check_in).days
    if nights < 1:
        raise ApiError("Check-out must be after check-in", fields={"checkOut": "order"})
    if nights > 60:
        raise ApiError("Stays are limited to 60 nights", fields={"checkOut": "range"})
    guests = parse_int(block.get("guests"), "guests", 1, 9, default=1)
    rooms = parse_int(block.get("rooms"), "rooms", 1, 5, default=1)
    if rooms > guests:
        raise ApiError("You cannot book more rooms than guests", fields={"rooms": "range"})
    room_type = str(block.get("roomType") or "standard")
    spec = ROOM_TYPES.get(room_type)
    if spec is None:
        raise ApiError("Unknown room type", fields={"roomType": "invalid"})
    if guests > rooms * spec["capacity"]:
        raise ApiError(
            f"A {spec['name'].lower()} sleeps {spec['capacity']}. Add rooms or choose a bigger room.",
            fields={"rooms": "capacity"},
        )
    return {
        "offer": offer,
        "check_in": check_in,
        "check_out": check_out,
        "nights": nights,
        "guests": guests,
        "rooms": rooms,
        "room_type": room_type,
    }


def _parse_car(block: dict) -> dict:
    offer = _offer(block, "offerId", "car")
    pickup = parse_date(block.get("pickupDate"), "pickupDate")
    dropoff = parse_date(block.get("dropoffDate"), "dropoffDate")
    if dropoff < pickup:
        raise ApiError("Drop-off cannot be before pick-up", fields={"dropoffDate": "order"})
    days = max(1, (dropoff - pickup).days)
    if days > 60:
        raise ApiError("Rentals are limited to 60 days", fields={"dropoffDate": "range"})
    return {"offer": offer, "pickup": pickup, "dropoff": dropoff, "days": days}


def _parse_tour(block: dict) -> dict:
    offer = _offer(block, "offerId", "tour")
    return {
        "offer": offer,
        "day": parse_date(block.get("date"), "date"),
        "participants": parse_int(block.get("participants"), "participants", 1, 20, default=1),
    }


def _parse_extras(raw) -> list[dict]:
    if raw in (None, []):
        return []
    if not isinstance(raw, list) or len(raw) > 60:
        raise ApiError("Too many extras")
    out = []
    for e in raw:
        e = e if isinstance(e, dict) else {}
        code = str(e.get("code") or "").strip()
        if not code:
            raise ApiError("An extra is missing its code")
        details = e.get("details") if isinstance(e.get("details"), dict) else {}
        out.append(
            {
                "code": code,
                "quantity": e.get("quantity"),
                "passengerIndex": e.get("passengerIndex"),
                "leg": e.get("leg"),
                "details": {k: str(details[k])[:n] for k, n in TRANSFER_KEYS.items() if details.get(k)},
            }
        )
    return out


def parse_cart(data: dict) -> Cart:
    cart = Cart()
    if isinstance(data.get("flight"), dict):
        cart.flight = _parse_flight(data["flight"])
    if isinstance(data.get("hotel"), dict):
        cart.hotel = _parse_hotel(data["hotel"])
    if isinstance(data.get("car"), dict):
        cart.car = _parse_car(data["car"])
    if isinstance(data.get("tour"), dict):
        cart.tour = _parse_tour(data["tour"])
    comps = cart.components
    if not comps:
        raise ApiError("Your cart is empty")
    if comps not in ({"flight"}, {"hotel"}, {"car"}, {"tour"}, {"flight", "hotel"}):
        raise ApiError("Book a car or a tour on its own, or a flight and a stay together")
    cart.extras = _parse_extras(data.get("extras"))
    promo = str(data.get("promoCode") or "").strip().upper()
    cart.promo_code = promo[:30] or None
    cart.redeem_points = parse_int(data.get("redeemPoints"), "redeemPoints", 0, 10_000_000, default=0)
    return cart


# ── Pricing ──────────────────────────────────────────────


def _line(kind: str, component: str, label: str, qty: float, unit: float, key: str, **extra) -> dict:
    return {
        "key": key,
        "kind": kind,
        "component": component,
        "label": label,
        "quantity": qty,
        "unitPrice": round(unit, 2),
        "amount": round(qty * unit, 2),
        **extra,
    }


def _flight_unit(offer: dict) -> float:
    if offer["source"] == "inventory":
        row = db.session.get(Flight, int(offer["dbId"]))
        if row is None:
            raise ApiError("That flight is no longer available", 404, "not_found")
        return float(row.price)
    return float(offer["price"])


def _core_lines(cart: Cart) -> list[dict]:
    lines: list[dict] = []
    if cart.flight:
        f = cart.flight
        for leg, offer in (("out", f["out"]), ("ret", f["ret"])):
            if offer is None:
                continue
            what = "Outbound" if leg == "out" else "Return"
            lines.append(
                _line(
                    "flight", "flight",
                    f"{what} {offer['flightNumber']}, {offer['origin']} to {offer['destination']}",
                    f["passengers"], _flight_unit(offer), f"flight-{leg}", leg=leg,
                )
            )
    if cart.hotel:
        h, offer = cart.hotel, cart.hotel["offer"]
        if offer["source"] == "inventory":
            row = db.session.get(Hotel, int(offer["dbId"]))
            if row is None:
                raise ApiError("That hotel is no longer available", 404, "not_found")
            nightly = float(row.price_per_night)
        else:
            nightly = float(offer["pricePerNight"])
        spec = ROOM_TYPES[h["room_type"]]
        rate = round(nightly * spec["multiplier"], 2)
        label = f"{offer['name']}, {spec['name']}, {h['nights']} night{'s' if h['nights'] != 1 else ''}"
        if h["rooms"] > 1:
            label += f", {h['rooms']} rooms"
        lines.append(_line("hotel", "hotel", label, h["nights"] * h["rooms"], rate, "hotel"))
    if cart.car:
        c, offer = cart.car, cart.car["offer"]
        row = db.session.get(Car, int(offer["dbId"]))
        if row is None or not row.active:
            raise ApiError("That car is no longer available", 404, "not_found")
        lines.append(
            _line("car", "car", f"{row.name}, {c['days']} day{'s' if c['days'] != 1 else ''}", c["days"], float(row.price_per_day), "car")
        )
    if cart.tour:
        t, offer = cart.tour, cart.tour["offer"]
        row = db.session.get(Tour, int(offer["dbId"]))
        if row is None or not row.active:
            raise ApiError("That tour is no longer available", 404, "not_found")
        lines.append(
            _line("tour", "tour", row.name, t["participants"], float(row.price_per_person), "tour")
        )
    return lines


def _stay_nights_count(cart: Cart) -> int:
    return cart.hotel["nights"] if cart.hotel else 0


def _extra_lines(cart: Cart) -> list[dict]:
    if not cart.extras:
        return []
    codes = {e["code"] for e in cart.extras}
    catalogue = {a.code: a for a in db.session.query(AddOn).filter(AddOn.code.in_(codes), AddOn.active.is_(True))}
    lines: list[dict] = []
    seen: set[tuple] = set()
    insurance = 0
    legs = {"out"} | ({"ret"} if cart.flight and cart.flight["ret"] else set())
    for e in cart.extras:
        addon = catalogue.get(e["code"])
        if addon is None:
            raise ApiError(f"{e['code']} is not available", fields={"extras": "unknown"})
        applicable = addon.applies() & cart.components
        if not applicable:
            raise ApiError(f"{addon.name} does not apply to this booking", fields={"extras": "not_applicable"})
        component = sorted(applicable, key=("flight", "hotel", "tour", "car").index)[0]
        idx, leg = e["passengerIndex"], e["leg"]
        if addon.category in PASSENGER_CATEGORIES:
            if idx is None or leg is None:
                raise ApiError(f"Choose a traveller and a flight for {addon.name}", fields={"extras": "target"})
            idx = parse_int(idx, "passengerIndex", 0, cart.travellers - 1)
            if leg not in legs:
                raise ApiError("That flight is not in your booking", fields={"extras": "leg"})
        else:
            idx, leg = None, None
        key = (addon.code, idx, leg)
        if key in seen:
            raise ApiError(f"{addon.name} is listed twice", fields={"extras": "duplicate"})
        seen.add(key)
        if addon.category == "insurance":
            insurance += 1
            if insurance > 1:
                raise ApiError("Choose one insurance plan", fields={"extras": "insurance"})

        if addon.per == "traveller":
            qty, mult = 1, cart.travellers
        elif addon.per == "guest_night":
            qty, mult = 1, cart.hotel["guests"] * cart.hotel["nights"] if cart.hotel else 1
        elif addon.per == "night":
            qty = parse_int(e["quantity"], "quantity", 1, addon.max_qty, default=1)
            mult = _stay_nights_count(cart) or 1
        elif addon.per == "day":
            qty = parse_int(e["quantity"], "quantity", 1, addon.max_qty, default=1)
            mult = cart.car["days"] if cart.car else 1
        else:
            qty, mult = parse_int(e["quantity"], "quantity", 1, addon.max_qty, default=1), 1
        amount = round(addon.price * qty * mult, 2)
        lines.append(
            {
                "key": f"extra-{addon.code}-{idx}-{leg}",
                "kind": "extra",
                "component": component,
                "category": addon.category,
                "code": addon.code,
                "addonId": addon.id,
                "label": addon.name,
                "quantity": qty * mult,
                "unitPrice": addon.price,
                "amount": amount,
                "passengerIndex": idx,
                "leg": leg,
                "details": e["details"] if addon.category == "transfer" else {},
            }
        )
    return lines


def _seat_lines(cart: Cart) -> list[dict]:
    if not cart.flight:
        return []
    return [
        {
            "key": f"seat-{s['leg']}-{s['passengerIndex']}",
            "kind": "seat",
            "component": "flight",
            "category": "seat",
            "code": "seat",
            "label": f"Seat {s['seat']}",
            "quantity": 1,
            "unitPrice": s["price"],
            "amount": s["price"],
            "passengerIndex": s["passengerIndex"],
            "leg": s["leg"],
            "details": {"seat": s["seat"]},
        }
        for s in cart.flight["seats"]
    ]


def check_promo(code: str, booking_type: str, core: float, email: str | None) -> PromoCode:
    """Return the promo if it may be used on this booking, else raise with a plain reason."""
    promo = db.session.query(PromoCode).filter(func.upper(PromoCode.code) == code.upper()).first()

    def bad(message: str):
        raise ApiError(message, fields={"promoCode": message})

    if promo is None or not promo.active:
        bad("That code is not valid")
    today = utcnow().date()
    if promo.valid_from and today < promo.valid_from:
        bad("That code is not active yet")
    if promo.valid_until and today > promo.valid_until:
        bad("That code has expired")
    if promo.max_uses is not None and promo.used_count >= promo.max_uses:
        bad("That code has been fully used")
    applies = promo.applies()
    eligible = booking_type in applies or (booking_type == "bundle" and applies & {"flight", "hotel"})
    if not eligible:
        bad("That code does not apply to this booking")
    if core < promo.min_spend:
        bad(f"Spend at least {promo.min_spend:,.0f} to use this code")
    if email:
        used = (
            db.session.query(func.count(Booking.id))
            .filter(
                Booking.promo_code == promo.code,
                func.lower(Booking.guest_email) == email.lower(),
                Booking.status.in_(("pending", "confirmed")),
            )
            .scalar()
        )
        if used >= promo.per_email_limit:
            bad("You have already used that code")
    return promo


def promo_amount(promo: PromoCode, base: float) -> float:
    raw = base * promo.value / 100 if promo.kind == "percent" else promo.value
    if promo.max_discount is not None:
        raw = min(raw, promo.max_discount)
    return round(min(raw, base), 2)


def quote(cart: Cart, *, user_id: int | None = None, email: str | None = None) -> dict:
    """Price a cart. ``user_id`` enables points; ``email`` enables per-email promo limits."""
    core = _core_lines(cart)
    extras = _extra_lines(cart) + _seat_lines(cart)
    core_total = round(sum(line["amount"] for line in core), 2)
    extras_total = round(sum(line["amount"] for line in extras), 2)
    gross = round(core_total + extras_total, 2)
    lines = core + extras

    discount_cap = round(core_total * MAX_TOTAL_DISCOUNT, 2)
    discount = 0.0
    if cart.booking_type == "bundle":
        bundle = round(core_total * BUNDLE_DISCOUNT, 2)
        discount += bundle
        lines.append(_line("discount", "all", "Flight and stay bundle", 1, -bundle, "discount-bundle"))
    promo_info = None
    if cart.promo_code:
        promo = check_promo(cart.promo_code, cart.booking_type, core_total, email)
        amount = promo_amount(promo, core_total - discount)
        amount = round(max(0.0, min(amount, discount_cap - discount)), 2)
        discount += amount
        promo_info = {"code": promo.code, "description": promo.description, "discount": amount}
        lines.append(_line("discount", "all", f"Promo {promo.code}", 1, -amount, "discount-promo"))

    payable = round(max(0.0, gross - discount), 2)
    points = 0
    points_value = 0.0
    allowance = 0
    if user_id:
        allowance = loyalty.max_redeemable(user_id, payable)
    if cart.redeem_points:
        if not user_id:
            raise ApiError("Sign in to use your points", 401, "auth_required", fields={"redeemPoints": "auth"})
        if cart.redeem_points > loyalty.balance(user_id):
            raise ApiError("You do not have that many points", 409, "insufficient_points", fields={"redeemPoints": "balance"})
        points = min(cart.redeem_points, allowance)
        points_value = round(points * POINT_VALUE, 2)
        if points:
            lines.append(_line("points", "all", f"{points:,} points", 1, -points_value, "points"))
    total = round(max(0.0, payable - points_value), 2)
    return {
        "currency": "PHP",
        "type": cart.booking_type,
        "lines": lines,
        "subtotal": gross,
        "coreTotal": core_total,
        "discount": round(discount, 2),
        "promo": promo_info,
        "pointsRedeemed": points,
        "pointsValue": points_value,
        "maxRedeemablePoints": allowance,
        "maxRedeemShare": MAX_REDEEM_SHARE,
        "total": total,
        "earnPoints": loyalty.points_to_earn(user_id, total),
    }


def check_availability(cart: Cart) -> None:
    """Best-effort early check for the quote endpoint; placing the order enforces it atomically."""
    if cart.hotel:
        h = cart.hotel
        offer = h["offer"]
        if offer["source"] == "inventory":
            row = db.session.get(Hotel, int(offer["dbId"]))
            if row:
                free = inventory.available(
                    "hotel", [(row.id, row.rooms_available or 0)], inventory.day_range(h["check_in"], h["nights"])
                )
                if free.get(row.id, 0) < h["rooms"]:
                    raise ApiError("That hotel is sold out for your dates", 409, "sold_out")
    if cart.car:
        c = cart.car
        row = db.session.get(Car, int(c["offer"]["dbId"]))
        if row:
            free = inventory.available("car", [(row.id, row.units_available)], inventory.day_range(c["pickup"], c["days"]))
            if free.get(row.id, 0) < 1:
                raise ApiError("That car is not available on your dates", 409, "sold_out")
    if cart.tour:
        t = cart.tour
        row = db.session.get(Tour, int(t["offer"]["dbId"]))
        if row:
            free = inventory.available("tour", [(row.id, row.daily_capacity)], [t["day"]])
            if free.get(row.id, 0) < t["participants"]:
                raise ApiError("Not enough spots left on that tour", 409, "sold_out")
