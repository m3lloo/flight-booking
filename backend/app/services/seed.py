"""Catalogue seeding. Inserts rows that are missing (matched by ``code``) and never touches
existing ones, so edits made in the admin dashboard survive a re-run."""
from __future__ import annotations

from ..catalogue import CARS, TOURS, addon_rows, promo_rows
from ..extensions import db
from ..models import SCHEMA_VERSION, AddOn, AppMeta, Car, PromoCode, Tour


def _missing(model, rows: list[dict]) -> list[dict]:
    have = {code for (code,) in db.session.query(model.code)}
    return [r for r in rows if r["code"] not in have]


def seed_catalogue() -> dict[str, int]:
    added = {}
    for name, model, rows in (
        ("addons", AddOn, addon_rows()),
        ("promos", PromoCode, promo_rows()),
        ("cars", Car, CARS),
        ("tours", Tour, TOURS),
    ):
        new = _missing(model, rows)
        db.session.add_all(model(**r) for r in new)
        added[name] = len(new)
    if db.session.get(AppMeta, "schema_version") is None:
        db.session.add(AppMeta(key="schema_version", value=str(SCHEMA_VERSION)))
    db.session.commit()
    return added
