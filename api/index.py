"""Vercel serverless WSGI entrypoint for the Flask app.

This file routes all incoming Vercel requests to the Flask WSGI `app`.
"""
from app import app

try:
    # vercel-wsgi exposes `handle_request` which adapts Vercel requests to WSGI
    from vercel_wsgi import handle_request

    def handler(request, response):
        return handle_request(app, request, response)

except Exception:
    # Fallback: expose WSGI `app` as `app` (some builders may detect it)
    # Keep `handler` for Vercel; if adapter isn't available the import will fail
    # and platforms that auto-detect WSGI apps can still use `app`.
    pass

# Expose `app` too, so alternative runtimes can import it directly
app = app
