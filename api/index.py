"""Vercel serverless entrypoint; the Flask app owns every /api route."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from backend.wsgi import app  # noqa: E402,F401
