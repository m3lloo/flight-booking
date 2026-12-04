"""Pasaje API: a Flask app factory serving JSON under /api."""
from __future__ import annotations

import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

from .errors import ApiError
from .extensions import db
from .models import SCHEMA_VERSION

CSRF_HEADER = "X-Requested-With"
CSRF_VALUE = "pasaje"


def create_app(overrides: dict | None = None) -> Flask:
    load_dotenv()
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))

    from .config import Config

    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    app.config.update(overrides or {})

    db.init_app(app)

    from . import models  # noqa: F401  (register tables)
    from .api import register_blueprints
    from .cli import register_cli

    register_blueprints(app)
    register_cli(app)
    _register_guards(app)
    _register_errors(app)
    _register_frontend(app)

    auto_create = app.config["AUTO_CREATE_TABLES"]
    if auto_create is None:
        auto_create = app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite")
    if auto_create:
        with app.app_context():
            try:
                db.create_all()
                from .services.seed import seed_catalogue

                seed_catalogue()
            except Exception:
                app.logger.exception("Could not create tables; run `flask reset-db`")

    return app


def _register_guards(app: Flask) -> None:
    @app.before_request
    def require_xhr_header():
        # Cross-site forms cannot set custom headers, so this blocks CSRF
        # on cookie-authenticated writes without a token round trip.
        if (
            request.path.startswith("/api/")
            and request.method not in ("GET", "HEAD", "OPTIONS")
            and request.headers.get(CSRF_HEADER) != CSRF_VALUE
        ):
            return ApiError("Missing request header", 403, "forbidden").to_response()

    @app.after_request
    def security_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.get("/api/health")
    def health():
        uri = app.config["SQLALCHEMY_DATABASE_URI"]
        kind = uri.split(":", 1)[0].split("+", 1)[0]
        body = {"status": "ok", "database": kind, "secretKeyConfigured": bool(os.getenv("FLASK_SECRET_KEY"))}
        if os.getenv("VERCEL") and kind == "sqlite":
            body["status"] = "misconfigured"
            body["problem"] = "POSTGRES_URL is not set, so data is not saved."
        version = _schema_version()
        body["schema"] = {"version": version, "expected": SCHEMA_VERSION, "ok": version >= SCHEMA_VERSION}
        if not body["schema"]["ok"] and "problem" not in body:
            body["status"] = "needs_migration"
            body["problem"] = "The database is behind this release. Run supabase_schema.txt in the Supabase SQL editor."
        return jsonify(body)


def _schema_version() -> int:
    from .models import AppMeta

    try:
        row = db.session.get(AppMeta, "schema_version")
        return int(row.value) if row else 0
    except Exception:  # noqa: BLE001 - a missing table just means "not migrated"
        db.session.rollback()
        return 0


def _register_errors(app: Flask) -> None:
    @app.errorhandler(ApiError)
    def api_error(err: ApiError):
        return err.to_response()

    @app.errorhandler(HTTPException)
    def http_error(err: HTTPException):
        if request.path.startswith("/api/"):
            return {"error": {"code": err.name.lower().replace(" ", "_"), "message": err.description}}, err.code
        return err

    @app.errorhandler(Exception)
    def unexpected(err: Exception):
        app.logger.exception("Unhandled error")
        db.session.rollback()
        return {"error": {"code": "server_error", "message": "Something went wrong"}}, 500


def _register_frontend(app: Flask) -> None:
    """Serve the built React app when it exists (single-server deployments)."""
    dist = os.path.abspath(app.config["FRONTEND_DIST"])

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path: str):
        if path.startswith("api/"):
            return {"error": {"code": "not_found", "message": "Not found"}}, 404
        if not os.path.isdir(dist):
            return {"message": "Pasaje API is running. Run `python wsgi.py` to build and serve the frontend."}
        target = os.path.join(dist, path)
        if path and os.path.isfile(target):
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")
