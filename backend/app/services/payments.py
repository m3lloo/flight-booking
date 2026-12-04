"""Payments.

Only a sandbox provider exists. It never sees a real card: it accepts a short list of published test
card numbers, keeps the brand and last four digits, and drops the rest. Wire a live provider
(PayMongo, Stripe) in behind the same ``charge`` / ``refund`` pair when you are ready.
"""
from __future__ import annotations

import re
import secrets
from dataclasses import dataclass
from datetime import date

from flask import current_app

from ..errors import ApiError
from ..models import Payment, utcnow

# number -> (brand, outcome)
TEST_CARDS: dict[str, tuple[str, str]] = {
    "4242424242424242": ("visa", "ok"),
    "4000056655665556": ("visa", "ok"),
    "5555555555554444": ("mastercard", "ok"),
    "378282246310005": ("amex", "ok"),
    "4000000000000002": ("visa", "card_declined"),
    "4000000000009995": ("visa", "insufficient_funds"),
    "4000000000000069": ("visa", "expired_card"),
    "4000000000000127": ("visa", "incorrect_cvc"),
}
DECLINES = {
    "card_declined": "Your card was declined.",
    "insufficient_funds": "Your card has insufficient funds.",
    "expired_card": "Your card has expired.",
    "incorrect_cvc": "Your card's security code is incorrect.",
}
METHODS = ("card", "gcash", "maya", "later")


@dataclass
class Charge:
    method: str
    status: str  # paid | pending
    brand: str | None = None
    last4: str | None = None
    ref: str | None = None


def mode() -> str:
    return current_app.config.get("PAYMENT_MODE", "sandbox")


def _parse_expiry(raw: str) -> tuple[int, int]:
    m = re.fullmatch(r"\s*(\d{1,2})\s*/\s*(\d{2}|\d{4})\s*", raw or "")
    if not m:
        raise ApiError("Enter the expiry as MM/YY", fields={"cardExpiry": "invalid"})
    month, year = int(m.group(1)), int(m.group(2))
    year += 2000 if year < 100 else 0
    if not 1 <= month <= 12:
        raise ApiError("Enter the expiry as MM/YY", fields={"cardExpiry": "invalid"})
    return month, year


def validate(payment: dict | None) -> dict:
    """Normalise the client's payment block. Never returns the card number or CVC."""
    payment = payment if isinstance(payment, dict) else {}
    method = str(payment.get("method") or "later").lower()
    if method not in METHODS:
        raise ApiError("Choose a payment method", fields={"paymentMethod": "invalid"})
    if mode() != "sandbox":
        raise ApiError("Online payments are not available right now", 503, "unavailable")
    if method != "card":
        return {"method": method}

    card = payment.get("card") if isinstance(payment.get("card"), dict) else {}
    number = re.sub(r"[\s-]", "", str(card.get("number") or ""))
    if number not in TEST_CARDS:
        raise ApiError(
            "Sandbox mode: use a test card such as 4242 4242 4242 4242. Real cards are not accepted.",
            fields={"cardNumber": "sandbox"},
        )
    month, year = _parse_expiry(str(card.get("expiry") or ""))
    today = date.today()
    if (year, month) < (today.year, today.month):
        raise ApiError("That card has expired", fields={"cardExpiry": "expired"})
    cvc = str(card.get("cvc") or "")
    if not re.fullmatch(r"\d{3,4}", cvc):
        raise ApiError("Enter the 3 or 4 digit security code", fields={"cardCvc": "invalid"})
    brand, outcome = TEST_CARDS[number]
    return {"method": "card", "brand": brand, "last4": number[-4:], "outcome": outcome}


def charge(checked: dict, amount: float) -> Charge:
    """Take payment now (or note that it is due later). Raises 402 when declined."""
    method = checked["method"]
    if method == "later":
        return Charge("later", "pending")
    if amount <= 0:
        return Charge(method, "paid", ref=f"sbx_{secrets.token_hex(8)}")
    if method == "card":
        outcome = checked["outcome"]
        if outcome != "ok":
            raise ApiError(DECLINES[outcome], 402, "payment_declined", fields={"cardNumber": outcome})
        return Charge("card", "paid", checked["brand"], checked["last4"], f"sbx_{secrets.token_hex(8)}")
    return Charge(method, "paid", ref=f"sbx_{secrets.token_hex(8)}")


def record(booking, result: Charge, amount: float) -> Payment:
    row = Payment(
        method=result.method,
        status=result.status,
        amount=round(amount, 2),
        currency=booking.currency,
        provider="sandbox",
        provider_ref=result.ref,
        card_brand=result.brand,
        card_last4=result.last4,
        paid_at=utcnow() if result.status == "paid" else None,
    )
    booking.payments.append(row)
    return row


def refund(booking, amount: float) -> float:
    """Refund up to ``amount`` across the booking's paid payments; returns what was refunded."""
    left = round(max(0.0, amount), 2)
    done = 0.0
    for p in booking.payments:
        if left <= 0:
            break
        if p.status not in ("paid", "partially_refunded"):
            continue
        room = round(p.amount - p.refunded_amount, 2)
        part = min(room, left)
        if part <= 0:
            continue
        p.refunded_amount = round(p.refunded_amount + part, 2)
        p.refunded_at = utcnow()
        p.status = "refunded" if p.refunded_amount >= p.amount else "partially_refunded"
        left = round(left - part, 2)
        done = round(done + part, 2)
    return done
