"""Customer emails about bookings. Failures are logged, never raised."""
from __future__ import annotations

import logging

from flask import current_app, has_request_context, request

from ..models import Booking
from . import documents, mailer

log = logging.getLogger(__name__)


def base_url() -> str:
    configured = current_app.config.get("PUBLIC_URL", "")
    if configured:
        return configured
    return request.host_url if has_request_context() else ""


def confirmation(booking: Booking) -> str:
    try:
        subject, text, html = documents.confirmation_email(booking, base_url())
        attachments = []
        if booking.status == "confirmed":
            try:
                attachments = [(f"pasaje-{booking.reference}.pdf", documents.eticket_pdf(booking), "application/pdf")]
            except ImportError:
                log.warning("fpdf2/segno not installed; sending without the e-ticket PDF")
        kind = "receipt" if booking.status == "confirmed" else "confirmation"
        return mailer.send(booking.guest_email, subject, text, html, attachments, kind=kind, booking_id=booking.id)
    except Exception:  # noqa: BLE001 - mail must never undo a booking
        log.exception("Could not send confirmation for %s", booking.reference)
        return "failed"


def cancellation(booking: Booking, refund: float) -> str:
    try:
        subject, text, html = documents.cancellation_email(booking, refund)
        return mailer.send(booking.guest_email, subject, text, html, kind="cancellation", booking_id=booking.id)
    except Exception:  # noqa: BLE001
        log.exception("Could not send cancellation for %s", booking.reference)
        return "failed"
