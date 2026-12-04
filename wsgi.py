"""Run everything with `py wsgi.py`: builds the React frontend if needed, then serves it with the API."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "dist"


def _stale() -> bool:
    index = DIST / "index.html"
    if not index.exists():
        return True
    built = index.stat().st_mtime
    watched = [FRONTEND / "index.html", FRONTEND / "package.json", FRONTEND / "vite.config.ts"]
    watched += [p for p in (FRONTEND / "src").rglob("*") if p.is_file()]
    watched += [p for p in (FRONTEND / "public").rglob("*") if p.is_file()]
    return any(p.stat().st_mtime > built for p in watched)


def build_frontend() -> None:
    npm = shutil.which("npm")
    if npm is None:
        if not (DIST / "index.html").exists():
            sys.exit("Node.js is required to build the frontend. Install it from https://nodejs.org")
        return
    if not (FRONTEND / "node_modules").exists():
        subprocess.run([npm, "install"], cwd=FRONTEND, check=True)
    if _stale():
        print("Building frontend...")
        subprocess.run([npm, "run", "build"], cwd=FRONTEND, check=True)


# Under a WSGI server (gunicorn, Vercel) just expose the app; building happens only when run directly.
from backend.app import create_app  # noqa: E402

app = create_app()

if __name__ == "__main__":
    build_frontend()
    port = int(os.getenv("PORT", "5000"))
    print(f"Pasaje running at http://localhost:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)
