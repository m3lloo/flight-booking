"""Loyalty points: a ledger per user. Balance and tier are always derived from it."""
from __future__ import annotations

from sqlalchemy import func

from ..catalogue import LOYALTY_TIERS, MAX_REDEEM_SHARE, POINT_VALUE, POINTS_PER_PESOS
from ..errors import ApiError
from ..extensions import db
from ..models import Booking, LoyaltyEntry


def balance(user_id: int) -> int:
    return int(db.session.query(func.coalesce(func.sum(LoyaltyEntry.points), 0)).filter_by(user_id=user_id).scalar())


def lifetime(user_id: int) -> int:
    kinds = ("earn", "bonus", "reverse_earn")
    return int(
        db.session.query(func.coalesce(func.sum(LoyaltyEntry.points), 0))
        .filter(LoyaltyEntry.user_id == user_id, LoyaltyEntry.kind.in_(kinds))
        .scalar()
    )


def tier_for(points: int) -> tuple[str, float]:
    name, mult = LOYALTY_TIERS[0][0], LOYALTY_TIERS[0][2]
    for tier, need, m in LOYALTY_TIERS:
        if points >= need:
            name, mult = tier, m
    return name, mult


def summary(user_id: int, history: int = 20) -> dict:
    total, life = balance(user_id), max(0, lifetime(user_id))
    name, mult = tier_for(life)
    upcoming = next(((t, need) for t, need, _ in LOYALTY_TIERS if need > life), None)
    rows = (
        db.session.query(LoyaltyEntry)
        .filter_by(user_id=user_id)
        .order_by(LoyaltyEntry.id.desc())
        .limit(history)
        .all()
    )
    return {
        "balance": total,
        "balanceValue": round(total * POINT_VALUE, 2),
        "lifetime": life,
        "tier": name,
        "earnMultiplier": mult,
        "nextTier": {"name": upcoming[0], "pointsNeeded": upcoming[1] - life} if upcoming else None,
        "pointValue": POINT_VALUE,
        "history": [r.to_dict() for r in rows],
    }


def max_redeemable(user_id: int, payable: float) -> int:
    """Points the user may spend on a bill of ``payable`` pesos."""
    by_share = int((payable * MAX_REDEEM_SHARE) / POINT_VALUE)
    return max(0, min(balance(user_id), by_share))


def points_to_earn(user_id: int | None, paid_total: float) -> int:
    if not user_id:
        return 0
    _, mult = tier_for(max(0, lifetime(user_id)))
    return int((paid_total / POINTS_PER_PESOS) * mult)


def redeem(user_id: int, booking: Booking, points: int) -> None:
    if points <= 0:
        return
    if points > balance(user_id):
        raise ApiError("You do not have that many points", 409, "insufficient_points", fields={"redeemPoints": "balance"})
    db.session.add(
        LoyaltyEntry(user_id=user_id, booking_id=booking.id, points=-points, kind="redeem", note=f"Booking {booking.reference}")
    )


def award(booking: Booking) -> int:
    """Credit points once per booking, when it becomes paid. Returns points granted."""
    if not booking.user_id:
        return 0
    exists = (
        db.session.query(LoyaltyEntry.id)
        .filter_by(user_id=booking.user_id, booking_id=booking.id, kind="earn")
        .first()
    )
    if exists:
        return 0
    earned = points_to_earn(booking.user_id, booking.total_price)
    if earned > 0:
        db.session.add(
            LoyaltyEntry(user_id=booking.user_id, booking_id=booking.id, points=earned, kind="earn", note=f"Booking {booking.reference}")
        )
    return earned


def reverse_for_cancellation(booking: Booking) -> None:
    """Give back redeemed points and take back earned ones."""
    if not booking.user_id:
        return
    rows = db.session.query(LoyaltyEntry).filter_by(user_id=booking.user_id, booking_id=booking.id).all()
    kinds = {r.kind for r in rows}
    earned = sum(r.points for r in rows if r.kind == "earn")
    redeemed = -sum(r.points for r in rows if r.kind == "redeem")
    if earned and "reverse_earn" not in kinds:
        db.session.add(
            LoyaltyEntry(user_id=booking.user_id, booking_id=booking.id, points=-earned, kind="reverse_earn", note=f"Cancelled {booking.reference}")
        )
    if redeemed and "refund_redeem" not in kinds:
        db.session.add(
            LoyaltyEntry(user_id=booking.user_id, booking_id=booking.id, points=redeemed, kind="refund_redeem", note=f"Cancelled {booking.reference}")
        )
