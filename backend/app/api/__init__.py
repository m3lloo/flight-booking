from flask import Flask

from . import auth, bookings, flights, hotels


def register_blueprints(app: Flask) -> None:
    for module in (flights, hotels, bookings, auth):
        app.register_blueprint(module.bp)
