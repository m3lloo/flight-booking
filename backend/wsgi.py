"""WSGI entrypoint: `flask --app backend.wsgi run`."""
from backend.app import create_app

app = create_app()
