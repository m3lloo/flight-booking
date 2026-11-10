"""Tiny per-process sliding-window limiter.

Good enough to blunt accidental hammering; put a real limiter (CDN, Redis)
in front of a multi-instance deployment.
"""
from __future__ import annotations

import time
from threading import Lock

_lock = Lock()
_hits: dict[str, list[float]] = {}


def limited(key: str, limit: int, period: int) -> bool:
    now = time.monotonic()
    with _lock:
        recent = [t for t in _hits.get(key, []) if now - t < period]
        if len(recent) >= limit:
            _hits[key] = recent
            return True
        recent.append(now)
        _hits[key] = recent
        return False
