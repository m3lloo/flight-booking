"""Vercel Python entrypoint: export the WSGI `app` callable.

Vercel's Python builder will detect an exported WSGI callable named
`app` and serve it. Keep this file minimal to avoid import-time errors.
"""
from app import app

# Export `app` for the Vercel runtime to consume.
