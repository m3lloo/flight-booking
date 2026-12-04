"""Seat maps. Seats other passengers already hold are simulated deterministically, so the
same flight always shows the same map; real bookings are stored in ``booking_seat``."""
from __future__ import annotations

import hashlib

from ..catalogue import LEGROOM_ROWS, SEAT_LETTERS, SEAT_PRICES, SEAT_ROWS
from ..errors import ApiError
from ..extensions import db
from ..models import BookingSeat, Flight


def position(letter: str) -> str:
    return "window" if letter in "AF" else "aisle" if letter in "CD" else "middle"


def zone(row: int) -> str:
    return "legroom" if row in LEGROOM_ROWS else "standard"


def price_for(code: str) -> float:
    return float(SEAT_PRICES[(zone(int(code[:-1])), position(code[-1]))])


def valid_code(code: str) -> bool:
    if not isinstance(code, str) or len(code) < 2 or code[-1] not in SEAT_LETTERS or not code[:-1].isdigit():
        return False
    return 1 <= int(code[:-1]) <= SEAT_ROWS


def flight_key(f: dict) -> str:
    return f"{f['flightNumber']}|{f['origin']}|{f['destination']}|{f['departureTime']}"


def _simulated_taken(key: str, code: str) -> bool:
    # A fixed share, independent of live stock, so a seat never flips between search and check-in.
    digest = hashlib.sha256(f"{key}:{code}".encode()).digest()
    return digest[0] / 255 < 0.3


def all_codes() -> list[str]:
    return [f"{r}{c}" for r in range(1, SEAT_ROWS + 1) for c in SEAT_LETTERS]


def find_flight_row(offer: dict) -> Flight | None:
    if offer.get("source") == "inventory" and offer.get("dbId"):
        return db.session.get(Flight, int(offer["dbId"]))
    from datetime import datetime

    return (
        db.session.query(Flight)
        .filter_by(
            flight_number=offer["flightNumber"],
            origin=offer["origin"],
            destination=offer["destination"],
            departure_time=datetime.fromisoformat(offer["departureTime"]),
        )
        .first()
    )


def taken_codes(offer: dict, exclude_booking_id: int | None = None) -> set[str]:
    key = flight_key(offer)
    row = find_flight_row(offer)
    held: set[str] = set()
    if row is not None:
        q = db.session.query(BookingSeat.seat_code).filter(BookingSeat.flight_id == row.id)
        if exclude_booking_id is not None:
            q = q.filter(BookingSeat.booking_id != exclude_booking_id)
        held = {c for (c,) in q}
    sim = {c for c in all_codes() if _simulated_taken(key, c)}
    return held | sim


def seat_map(offer: dict) -> dict:
    taken = taken_codes(offer)
    return {
        "rows": SEAT_ROWS,
        "letters": list(SEAT_LETTERS),
        "aisleAfter": "C",
        "seats": [
            {
                "code": code,
                "row": int(code[:-1]),
                "letter": code[-1],
                "position": position(code[-1]),
                "zone": zone(int(code[:-1])),
                "price": price_for(code),
                "taken": code in taken,
            }
            for code in all_codes()
        ],
    }


def check_choice(offer: dict, code: str) -> float:
    """Raise if ``code`` is not a free seat on this flight; otherwise return its fee."""
    if not valid_code(code):
        raise ApiError(f"{code} is not a seat on this aircraft", fields={"seat": "invalid"})
    if code in taken_codes(offer):
        raise ApiError(f"Seat {code} was just taken. Pick another.", 409, "seat_taken")
    return price_for(code)


def auto_assign(flight_id: int, offer_like: dict, wanted: int, avoid: set[str]) -> list[str]:
    """Free standard seats for check-in, window and aisle first, skipping paid legroom rows."""
    taken = taken_codes(offer_like) | avoid
    pool = [c for c in all_codes() if c not in taken and zone(int(c[:-1])) == "standard"]
    pool.sort(key=lambda c: (position(c[-1]) == "middle", int(c[:-1])))
    if len(pool) < wanted:
        raise ApiError("No free seats are left to assign", 409, "sold_out")
    return pool[:wanted]
