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

    AMADEUS_API_KEY = os.getenv("AMADEUS_API_KEY", "")
    AMADEUS_API_SECRET = os.getenv("AMADEUS_API_SECRET", "")
    AMADEUS_BASE_URL = os.getenv("AMADEUS_BASE_URL", "https://test.api.amadeus.com")
    AMADEUS_CURRENCY = os.getenv("AMADEUS_CURRENCY", "PHP")

    OFFER_CACHE_TTL = int(os.getenv("OFFER_CACHE_TTL", str(20 * 60)))

    RATE_LIMIT_MAX = int(os.getenv("RATE_LIMIT_MAX", "30"))
    RATE_LIMIT_PERIOD = int(os.getenv("RATE_LIMIT_PERIOD", "60"))

    # None means "decide from the final database URL" (on for SQLite only).
    # Real databases are managed with `flask db upgrade`.
    AUTO_CREATE_TABLES = (os.getenv("AUTO_CREATE_TABLES") == "1") if os.getenv("AUTO_CREATE_TABLES") else None
    FRONTEND_DIST = os.getenv(
        "FRONTEND_DIST",
        os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"),
    )
