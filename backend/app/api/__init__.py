from flask import Flask

from . import account, admin, auth, bookings, cars, checkout, cron, flights, hotels, tours


def register_blueprints(app: Flask) -> None:
    for module in (flights, hotels, cars, tours, checkout, bookings, account, auth, admin, cron):
        app.register_blueprint(module.bp)
