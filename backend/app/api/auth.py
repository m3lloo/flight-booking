from __future__ import annotations

from flask import Blueprint, jsonify, session
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from ..errors import ApiError
from ..extensions import db
from ..models import User
from ..validation import EMAIL, json_body
from ._shared import enforce_rate_limit

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

# Compared against when the account does not exist, so timing does not leak it.
_DUMMY_HASH = generate_password_hash("not-a-real-password")


def _current() -> User | None:
    uid = session.get("user_id")
    return db.session.get(User, uid) if uid else None


@bp.get("/me")
def me():
    user = _current()
    return jsonify({"user": user.to_dict() if user else None})


@bp.post("/signup")
def signup():
    enforce_rate_limit("auth", 10)
    data = json_body()
    name = str(data.get("name") or "").strip()[:200]
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    fields = {}
    if not EMAIL.match(email) or len(email) > 200:
        fields["email"] = "Enter a valid email address"
    if len(password) < 8:
        fields["password"] = "Use at least 8 characters"
    if fields:
        raise ApiError("Check the highlighted details", fields=fields)
    user = User(email=email, name=name, password_hash=generate_password_hash(password))
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(
            "An account with that email already exists",
            409,
            "conflict",
            fields={"email": "Already registered"},
        ) from None
    session["user_id"] = user.id
    session.permanent = True
    return jsonify({"user": user.to_dict()}), 201


@bp.post("/login")
def login():
    enforce_rate_limit("auth", 10)
    data = json_body()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    user = User.query.filter_by(email=email).first()
    ok = check_password_hash(user.password_hash if user else _DUMMY_HASH, password)
    if not user or not ok:
        raise ApiError("Email or password is incorrect", 401, "invalid_credentials")
    session["user_id"] = user.id
    session.permanent = True
    return jsonify({"user": user.to_dict()})


@bp.post("/logout")
def logout():
    session.pop("user_id", None)
    return jsonify({"user": None})
