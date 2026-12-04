"""Day-level stock for hotels (nights), cars (days) and tours (dates).

Each (kind, item, day) row counts units already sold. A sale is one conditional UPDATE per day,
so two buyers racing for the last room cannot both win, whatever the database.
"""
from __future__ import annotations

from collections.abc import Iterable
from datetime import date, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ..errors import ApiError
from ..extensions import db
from ..models import InventoryDay


def day_range(start: date, count: int) -> list[date]:
    return [start + timedelta(days=i) for i in range(max(1, count))]


def _insert_missing(kind: str, item_id: int, days: Iterable[date]) -> None:
    rows = [{"kind": kind, "item_id": item_id, "day": d, "booked": 0} for d in days]
    if not rows:
        return
    dialect = db.session.get_bind().dialect.name
    maker = pg_insert if dialect == "postgresql" else sqlite_insert
    db.session.execute(maker(InventoryDay).values(rows).on_conflict_do_nothing())


def reserve(kind: str, item_id: int, capacity: int, days: list[date], units: int, what: str) -> None:
    """Take ``units`` on every day, or raise sold_out. The caller rolls back on error."""
    _insert_missing(kind, item_id, days)
    for d in days:
        claimed = db.session.execute(
            update(InventoryDay)
            .where(
                InventoryDay.kind == kind,
                InventoryDay.item_id == item_id,
                InventoryDay.day == d,
                InventoryDay.booked + units <= capacity,
            )
            .values(booked=InventoryDay.booked + units)
        )
        if claimed.rowcount != 1:
            raise ApiError(f"{what} is sold out for your dates", 409, "sold_out")


def release(kind: str, item_id: int, days: list[date], units: int) -> None:
    for d in days:
        db.session.execute(
            update(InventoryDay)
            .where(
                InventoryDay.kind == kind,
                InventoryDay.item_id == item_id,
                InventoryDay.day == d,
                InventoryDay.booked >= units,
            )
            .values(booked=InventoryDay.booked - units)
        )


def peak_booked(kind: str, item_ids: list[int], days: list[date]) -> dict[int, int]:
    """Highest units sold on any of ``days``, per item. Items with no rows are absent."""
    if not item_ids or not days:
        return {}
    rows = db.session.execute(
        select(InventoryDay.item_id, func.max(InventoryDay.booked))
        .where(InventoryDay.kind == kind, InventoryDay.item_id.in_(item_ids), InventoryDay.day.in_(days))
        .group_by(InventoryDay.item_id)
    ).all()
    return {item: int(top or 0) for item, top in rows}


def available(kind: str, items: list[tuple[int, int]], days: list[date]) -> dict[int, int]:
    """``items`` is [(id, capacity)]; returns units still free on every one of ``days``."""
    peaks = peak_booked(kind, [i for i, _ in items], days)
    return {i: max(0, cap - peaks.get(i, 0)) for i, cap in items}
