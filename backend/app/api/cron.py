"""Scheduled jobs, called over HTTP by a scheduler (Vercel Cron, a GitHub Action, any cron).

Protected by CRON_SECRET: send ``Authorization: Bearer <secret>``. Vercel Cron does this by itself
when a CRON_SECRET environment variable exists. With no secret set the endpoints are closed.
"""
from __future__ import annotations

import hmac

from flask import Blueprint, current_app, jsonify, request

from ..errors import ApiError
from ..services import alerts, checkout

bp = Blueprint("cron", __name__, url_prefix="/api/cron")


def _authorised() -> None:
    secret = current_app.config["CRON_SECRET"]
    sent = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not secret or not hmac.compare_digest(sent, secret):
        raise ApiError("Not allowed", 403, "forbidden")


@bp.route("/maintenance", methods=["GET", "POST"])
def maintenance():
    """Expire unpaid bookings and check price alerts."""
    _authorised()
    return jsonify({"expired": checkout.expire_pending(), **alerts.check_all()})
