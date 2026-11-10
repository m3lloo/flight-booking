"""Short-lived search-result cache, stored in the amadeus_cache table."""
from __future__ import annotations

import json
import uuid
from datetime import timedelta

from flask import current_app
from sqlalchemy.exc import SQLAlchemyError

from ..errors import ApiError
from ..extensions import db
from ..models import AmadeusCache, utcnow


def save(payload: list[dict]) -> str:
    """Store a result list and return its search id."""
    search_id = uuid.uuid4().hex
    ttl = current_app.config["OFFER_CACHE_TTL"]
    db.session.add(
        AmadeusCache(
            id=search_id,
            payload=json.dumps(payload),
            expires_at=utcnow() + timedelta(seconds=ttl),
        )
    )
    try:
        db.session.commit()
    except SQLAlchemyError as exc:
        db.session.rollback()
        current_app.logger.exception("Could not store search results")
        raise ApiError("Search is temporarily unavailable", 503, "unavailable") from exc
    return search_id


def load(search_id: str | None) -> list[dict] | None:
    if not search_id or len(search_id) > 36:
        return None
    row = db.session.get(AmadeusCache, search_id)
    if row and not row.is_expired():
        return json.loads(row.payload)
    return None
