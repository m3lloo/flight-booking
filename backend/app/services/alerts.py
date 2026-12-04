"""Price alerts: re-run a saved search and email the traveller when it reaches their target."""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from urllib.parse import urlencode

from ..extensions import db
from ..models import PriceAlert, User, loads, utcnow
from . import documents, mailer, notify, search

log = logging.getLogger(__name__)


def _date(value) -> date | None:
    try:
        return datetime.strptime(str(value), "%Y-%m-%d").date()
    except ValueError:
        return None


def current_price(alert: PriceAlert) -> float | None:
    """Lowest price for the alert's search today, or None when nothing is on offer."""
    p = loads(alert.params, {})
    if alert.kind == "flight":
        day = _date(p.get("date"))
        if not day:
            return None
        offers, _ = search.search_flights(
            str(p.get("origin", "")), str(p.get("destination", "")), day, int(p.get("passengers") or 1), str(p.get("cabin") or "ECONOMY")
        )
        return min((o["price"] for o in offers), default=None)
    check_in, check_out = _date(p.get("checkIn")), _date(p.get("checkOut"))
    if not check_in or not check_out or check_out <= check_in:
        return None
    offers, _ = search.search_hotels(str(p.get("city", "")), check_in, check_out, int(p.get("guests") or 1))
    return min((o["pricePerNight"] for o in offers), default=None)


def link_for(alert: PriceAlert) -> str:
    p = loads(alert.params, {})
    path = "/flights" if alert.kind == "flight" else "/hotels"
    return f"{notify.base_url().rstrip('/')}{path}?{urlencode({k: v for k, v in p.items() if v not in (None, '')})}"


def expired(alert: PriceAlert) -> bool:
    p = loads(alert.params, {})
    day = _date(p.get("date") if alert.kind == "flight" else p.get("checkIn"))
    return day is None or day < utcnow().date()


def check_one(alert: PriceAlert) -> dict:
    """Refresh one alert; returns {'price', 'notified'}. Commits."""
    if expired(alert):
        alert.active = False
        db.session.commit()
        return {"price": None, "notified": False}
    try:
        price = current_price(alert)
    except Exception:  # noqa: BLE001 - one bad search must not stop the batch
        log.exception("Alert %s search failed", alert.id)
        return {"price": None, "notified": False}
    alert.last_checked_at, alert.last_price = utcnow(), price
    notified = False
    if price is not None and price <= alert.target_price:
        due = alert.notified_at is None or alert.notified_at < utcnow() - timedelta(days=7)
        user = db.session.get(User, alert.user_id)
        if due and user:
            subject, text, html = documents.alert_email(alert.label, price, alert.target_price, link_for(alert))
            if mailer.send(user.email, subject, text, html, kind="alert") != "failed":
                alert.notified_at, notified = utcnow(), True
    elif price is not None:
        alert.notified_at = None  # re-arm once the price rises above the target
    db.session.commit()
    return {"price": price, "notified": notified}


def check_all(limit: int = 200) -> dict:
    alerts = db.session.query(PriceAlert).filter_by(active=True).order_by(PriceAlert.last_checked_at.asc().nullsfirst()).limit(limit).all()
    sent = 0
    for a in alerts:
        sent += int(check_one(a)["notified"])
    return {"checked": len(alerts), "notified": sent}
