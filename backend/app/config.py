"""Application configuration, read once from the environment."""
from __future__ import annotations

import logging
import os
import secrets
from urllib.parse import urlparse

log = logging.getLogger(__name__)


def _database_url() -> str:
    url = os.getenv("POSTGRES_URL") or os.getenv("DATABASE_URL")
    if not url:
        # Vercel's filesystem is read-only except /tmp, so a relative SQLite path would crash
        # the function on boot. Start anyway so /api/health can say what is wrong.
        default = "sqlite:////tmp/dev.db" if os.getenv("VERCEL") else "sqlite:///dev.db"
        fallback = os.getenv("SQLITE_FALLBACK", default)
        if os.getenv("VERCEL"):
            log.error("POSTGRES_URL is not set on Vercel; using a throwaway database at %s.", fallback)
        else:
            log.warning("No DATABASE_URL set; using %s (development only).", fallback)
        return fallback
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    # Name the driver: SQLAlchemy 2.1 would otherwise default to psycopg 3.
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
    host = urlparse(url).netloc
    if "supabase" in host and "sslmode" not in url:
        url += ("&" if "?" in url else "?") + "sslmode=require"
    return url


def _secret_key() -> str:
    key = os.getenv("FLASK_SECRET_KEY")
    if key and key != "123":
        return key
    log.warning(
        "FLASK_SECRET_KEY is missing or a placeholder; using a random key. "
        "Sessions will not survive a restart or span instances."
    )
    return secrets.token_hex(32)


class Config:
    SECRET_KEY = _secret_key()
    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = os.getenv("FLASK_ENV") == "production" or bool(
        os.getenv("VERCEL")
    )
    PERMANENT_SESSION_LIFETIME = 60 * 60 * 24 * 14

    CURRENCY = os.getenv("CURRENCY", "PHP")

    OFFER_CACHE_TTL = int(os.getenv("OFFER_CACHE_TTL", str(20 * 60)))

    # Payments: only "sandbox" exists. It accepts published test cards and never stores card data.
    PAYMENT_MODE = os.getenv("PAYMENT_MODE", "sandbox")

    # Email. Without SMTP_HOST, messages are logged and recorded as skipped.
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_STARTTLS = os.getenv("SMTP_STARTTLS", "1") != "0"
    MAIL_FROM = os.getenv("MAIL_FROM", "Pasaje <no-reply@localhost>")
    # Public site address, used in email links (falls back to the request host).
    PUBLIC_URL = os.getenv("PUBLIC_URL", "")

    # Flight times have no zone; "now" is UTC shifted by this many hours when comparing to them.
    LOCAL_UTC_OFFSET_HOURS = int(os.getenv("LOCAL_UTC_OFFSET_HOURS", "8"))

    # Accounts with these emails are administrators, in addition to users with role 'admin'.
    ADMIN_EMAILS = frozenset(
        e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()
    )
    # Shared secret for /api/cron/*. Vercel Cron sends it as a bearer token when CRON_SECRET is set.
    CRON_SECRET = os.getenv("CRON_SECRET", "")

    RATE_LIMIT_MAX = int(os.getenv("RATE_LIMIT_MAX", "30"))
    RATE_LIMIT_PERIOD = int(os.getenv("RATE_LIMIT_PERIOD", "60"))

    # None means "decide from the final database URL" (on for SQLite only).
    # Real databases are set up by running supabase_schema.txt.
    AUTO_CREATE_TABLES = (os.getenv("AUTO_CREATE_TABLES") == "1") if os.getenv("AUTO_CREATE_TABLES") else None
    FRONTEND_DIST = os.getenv(
        "FRONTEND_DIST",
        os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"),
    )
