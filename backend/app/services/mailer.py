"""Outgoing email over SMTP. Without SMTP settings, messages are logged and recorded as skipped.

Sending never raises: a mail problem must not undo a booking.
"""
from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage

from flask import current_app

from ..extensions import db
from ..models import EmailLog

log = logging.getLogger(__name__)

Attachment = tuple[str, bytes, str]  # filename, data, mime type


def configured() -> bool:
    return bool(current_app.config.get("SMTP_HOST"))


def send(
    to: str,
    subject: str,
    text: str,
    html: str | None = None,
    attachments: list[Attachment] | None = None,
    *,
    kind: str = "confirmation",
    booking_id: int | None = None,
) -> str:
    """Send one message; returns 'sent', 'failed' or 'skipped'. Records it in email_log."""
    cfg = current_app.config
    status, error = "skipped", None
    if configured():
        msg = EmailMessage()
        msg["From"] = cfg["MAIL_FROM"]
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(text)
        if html:
            msg.add_alternative(html, subtype="html")
        for name, data, mime in attachments or []:
            main, _, sub = mime.partition("/")
            msg.add_attachment(data, maintype=main, subtype=sub or "octet-stream", filename=name)
        try:
            port = int(cfg["SMTP_PORT"])
            if port == 465:
                server = smtplib.SMTP_SSL(cfg["SMTP_HOST"], port, timeout=15, context=ssl.create_default_context())
            else:
                server = smtplib.SMTP(cfg["SMTP_HOST"], port, timeout=15)
            with server:
                if port != 465 and cfg.get("SMTP_STARTTLS", True):
                    server.starttls(context=ssl.create_default_context())
                if cfg.get("SMTP_USER"):
                    server.login(cfg["SMTP_USER"], cfg["SMTP_PASSWORD"])
                server.send_message(msg)
            status = "sent"
        except (OSError, smtplib.SMTPException) as exc:
            status, error = "failed", str(exc)[:300]
            log.warning("Email to %s failed: %s", to, exc)
    else:
        log.info("SMTP not configured; skipped email to %s: %s", to, subject)
    try:
        db.session.add(
            EmailLog(booking_id=booking_id, to_email=to[:200], subject=subject[:200], kind=kind, status=status, error=error)
        )
        db.session.commit()
    except Exception:  # noqa: BLE001 - logging must never break the request
        db.session.rollback()
        log.exception("Could not record email log")
    return status
