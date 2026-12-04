"""`flask --app backend.wsgi <command>` helpers."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import click
from flask import Flask

from .extensions import db
from .models import Flight, Hotel, User
from .services.seed import seed_catalogue

# Sample schedule used only for local development.
ROUTES = [
    ("MNL", "Manila", "CEB", "Cebu", 85, "Pacific Air", "PX", 2450),
    ("CEB", "Cebu", "MNL", "Manila", 85, "Pacific Air", "PX", 2450),
    ("MNL", "Manila", "DVO", "Davao", 115, "Island Wings", "IW", 3100),
    ("MNL", "Manila", "SIN", "Singapore", 215, "Pacific Air", "PX", 6900),
    ("MNL", "Manila", "HKG", "Hong Kong", 130, "Island Wings", "IW", 5600),
    ("MNL", "Manila", "NRT", "Tokyo", 265, "Pacific Air", "PX", 14800),
    ("MNL", "Manila", "KUL", "Kuala Lumpur", 230, "Island Wings", "IW", 5200),
    ("MNL", "Manila", "BKK", "Bangkok", 220, "Pacific Air", "PX", 6400),
    # Return legs, so round trips work on the sample data.
    ("DVO", "Davao", "MNL", "Manila", 115, "Island Wings", "IW", 3100),
    ("SIN", "Singapore", "MNL", "Manila", 215, "Pacific Air", "PX", 6900),
    ("HKG", "Hong Kong", "MNL", "Manila", 130, "Island Wings", "IW", 5600),
    ("NRT", "Tokyo", "MNL", "Manila", 265, "Pacific Air", "PX", 14800),
    ("KUL", "Kuala Lumpur", "MNL", "Manila", 230, "Island Wings", "IW", 5200),
    ("BKK", "Bangkok", "MNL", "Manila", 220, "Pacific Air", "PX", 6400),
]
HOTELS = [
    ("Marina Lantern", "Singapore", "Singapore", 4, 5400, "Rooftop pool, breakfast, late checkout"),
    ("Harbour Row Suites", "Hong Kong", "Hong Kong", 4, 6200, "Harbour view, gym, breakfast"),
    ("Shibuya Garden Inn", "Tokyo", "Japan", 3, 4800, "Onsen bath, wifi, luggage storage"),
    ("Petaling House", "Kuala Lumpur", "Malaysia", 3, 2900, "Pool, wifi, airport shuttle"),
    ("Sukhumvit Courtyard", "Bangkok", "Thailand", 4, 3600, "Pool, spa, breakfast"),
    ("Cebu Seaside Lodge", "Cebu", "Philippines", 3, 3200, "Beachfront, breakfast, bike hire"),
]


def register_cli(app: Flask) -> None:
    @app.cli.command("init-db")
    def init_db():
        """Create any missing tables."""
        db.create_all()
        click.echo("Tables ready.")

    @app.cli.command("reset-db")
    @click.option("--keep-others", is_flag=True, help="Only drop Pasaje's own tables.")
    @click.confirmation_option(prompt="This DROPS tables and their data. Continue?")
    def reset_db(keep_others: bool):
        """Drop every table (or just Pasaje's) and recreate the Pasaje schema."""
        from sqlalchemy import MetaData, text

        if keep_others:
            db.drop_all()
        else:
            meta = MetaData()
            meta.reflect(bind=db.engine)
            meta.drop_all(bind=db.engine)
        db.create_all()
        if db.engine.dialect.name == "postgresql":
            with db.engine.begin() as conn:
                for table in db.metadata.tables:
                    conn.execute(text(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY'))
        click.echo("Fresh schema created: " + ", ".join(sorted(db.metadata.tables)))

    @app.cli.command("seed-catalogue")
    def seed_catalogue_cmd():
        """Add missing add-ons, promo codes, cars and tours. Existing rows are left alone."""
        added = seed_catalogue()
        click.echo("Added: " + ", ".join(f"{n} {k}" for k, n in added.items()))

    @app.cli.command("export-seed-sql")
    def export_seed_sql():
        """Print the catalogue as idempotent SQL (for supabase_schema.txt)."""
        from .seed_sql import seed_sql

        click.echo(seed_sql())

    @app.cli.command("make-admin")
    @click.argument("email")
    @click.option("--revoke", is_flag=True, help="Remove admin access instead.")
    def make_admin(email: str, revoke: bool):
        """Give (or take away) administrator access for an existing account."""
        user = User.query.filter_by(email=email.strip().lower()).first()
        if user is None:
            raise click.ClickException(f"No account for {email}. Sign up first.")
        user.role = "user" if revoke else "admin"
        db.session.commit()
        click.echo(f"{user.email} is now {user.role}.")

    @app.cli.command("check-alerts")
    def check_alerts_cmd():
        """Re-run saved price alerts and email travellers whose target was reached."""
        from .services import alerts

        click.echo(str(alerts.check_all()))

    @app.cli.command("expire-pending")
    def expire_pending_cmd():
        """Release stock held by unpaid bookings past their deadline."""
        from .services import checkout

        click.echo(f"Expired {checkout.expire_pending()} bookings.")

    @app.cli.command("seed-demo")
    @click.option("--days", default=30, show_default=True)
    @click.option("--force", is_flag=True, help="Allow seeding a non-SQLite database.")
    def seed_demo(days: int, force: bool):
        """Load sample flights and hotels for local development."""
        if not force and not app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite"):
            raise click.ClickException(
                "Refusing to add sample data to a non-SQLite database. Pass --force if you mean it."
            )
        seed_catalogue()
        if Flight.query.filter_by(source="inventory").count() or Hotel.query.filter_by(source="inventory").count():
            click.echo("Inventory already present; nothing to do.")
            return
        base = datetime.now(timezone.utc).replace(tzinfo=None, hour=0, minute=0, second=0, microsecond=0)
        for d in range(days):
            for o, oc, de, dc, mins, airline, code, price in ROUTES:
                for i, hour in enumerate((6, 11, 17)):
                    dep = base + timedelta(days=d, hours=hour)
                    db.session.add(
                        Flight(
                            flight_number=f"{code} {100 + i * 11 + len(o) + d % 7}",
                            airline=airline,
                            origin=o,
                            destination=de,
                            origin_city=oc,
                            destination_city=dc,
                            departure_time=dep,
                            arrival_time=dep + timedelta(minutes=mins),
                            price=price + i * 350,
                            seats_available=40 + (d * 7 + i * 13) % 80,
                        )
                    )
        for name, city, country, stars, price, amenities in HOTELS:
            db.session.add(
                Hotel(
                    name=name,
                    city=city,
                    country=country,
                    stars=stars,
                    price_per_night=price,
                    amenities=amenities,
                    description=f"{stars}-star stay in {city}.",
                    rooms_available=12,
                )
            )
        db.session.commit()
        click.echo("Sample flights, hotels, cars, tours and add-ons loaded.")
