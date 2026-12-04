"""Shared fixtures for the feature tests: a seeded app and a small API wrapper."""
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from backend.app import create_app
from backend.app.extensions import db
from backend.app.models import Flight, Hotel
from backend.app.services import rate_limit

H = {"X-Requested-With": "pasaje"}

# Set TEST_DATABASE_URL to a throwaway PostgreSQL to run the suite against it. The schema is then
# built by running supabase_schema.txt itself, which tests that file as well as the code.
PG_URL = os.getenv("TEST_DATABASE_URL")
SCHEMA_SQL = Path(__file__).resolve().parents[2] / "supabase_schema.txt"


def reset_postgres(url: str) -> None:
    import psycopg2

    conn = psycopg2.connect(url.replace("postgresql+psycopg2://", "postgresql://"))
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
        cur.execute(SCHEMA_SQL.read_text(encoding="utf-8"))
    conn.close()
TEST_CARD = {"method": "card", "card": {"number": "4242 4242 4242 4242", "expiry": "12/99", "cvc": "123"}}


def iso(d: date) -> str:
    return d.isoformat()


class Api:
    """Thin wrapper over a Flask test client that adds the CSRF header."""

    def __init__(self, app):
        self.app = app
        self.c = app.test_client()

    def get(self, url):
        return self.c.get(url)

    def post(self, url, body=None):
        return self.c.post(url, json=body if body is not None else {}, headers=H)

    def patch(self, url, body=None):
        return self.c.patch(url, json=body or {}, headers=H)

    def put(self, url, body=None):
        return self.c.put(url, json=body or {}, headers=H)

    def delete(self, url):
        return self.c.delete(url, headers=H)

    def fresh(self) -> "Api":
        """A second browser: no cookies."""
        return Api(self.app)

    def signup(self, email="ana@example.com", name="Ana Reyes"):
        r = self.post("/api/auth/signup", {"name": name, "email": email, "password": "longenough"})
        assert r.status_code == 201, r.json
        return r.json["user"]


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()


@pytest.fixture()
def app(tmp_path):
    uri = f"sqlite:///{tmp_path / 'f.db'}"
    if PG_URL:
        uri = PG_URL.replace("postgresql://", "postgresql+psycopg2://", 1)
        reset_postgres(uri)
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": uri,
            "RATE_LIMIT_MAX": 10_000,
            "ADMIN_EMAILS": frozenset({"boss@example.com"}),
            "CRON_SECRET": "s3cret",
        }
    )
    with app.app_context():
        base = datetime.combine(date.today() + timedelta(days=10), datetime.min.time())
        db.session.add_all(
            [
                Flight(flight_number="PX 101", airline="Pacific Air", origin="MNL", destination="CEB",
                       origin_city="Manila", destination_city="Cebu", departure_time=base + timedelta(hours=8),
                       arrival_time=base + timedelta(hours=9, minutes=30), price=2000, seats_available=5),
                Flight(flight_number="PX 103", airline="Pacific Air", origin="MNL", destination="CEB",
                       origin_city="Manila", destination_city="Cebu", departure_time=base + timedelta(hours=14),
                       arrival_time=base + timedelta(hours=15, minutes=30), price=2200, seats_available=50),
                Flight(flight_number="PX 102", airline="Pacific Air", origin="CEB", destination="MNL",
                       origin_city="Cebu", destination_city="Manila",
                       departure_time=base + timedelta(days=4, hours=10),
                       arrival_time=base + timedelta(days=4, hours=11, minutes=30), price=2500, seats_available=50),
                Hotel(name="Test Inn", city="Cebu", country="Philippines", stars=3, price_per_night=3000,
                      amenities="wifi, pool", rooms_available=1),
                Hotel(name="Big Inn", city="Cebu", country="Philippines", stars=4, price_per_night=2000,
                      amenities="wifi, breakfast", rooms_available=10),
            ]
        )
        db.session.commit()
    return app


@pytest.fixture()
def api(app):
    return Api(app)


# ── Request builders ─────────────────────────────────────

OUT_DAY = date.today() + timedelta(days=10)
BACK_DAY = OUT_DAY + timedelta(days=4)


def search_flights(api, round_trip=False, passengers=1):
    q = f"/api/flights/search?origin=MNL&destination=CEB&date={iso(OUT_DAY)}&passengers={passengers}"
    if round_trip:
        q += f"&returnDate={iso(BACK_DAY)}"
    r = api.get(q)
    assert r.status_code == 200, r.json
    return r.json


def flight_block(found, passengers=1, pick="PX 101", with_return=False, **extra):
    offer = next(o for o in found["offers"] if o["flightNumber"] == pick)
    block = {"searchId": found["searchId"], "offerId": offer["id"], "passengers": passengers, **extra}
    if with_return:
        block["returnOfferId"] = found["returnOffers"][0]["id"]
    return block


def travellers(n):
    return [{"fullName": f"Traveller Number{i}"} for i in range(n)]


def search_hotel(api, check_in, check_out, guests=2, rooms=1):
    r = api.get(f"/api/hotels/search?city=Cebu&checkIn={iso(check_in)}&checkOut={iso(check_out)}&guests={guests}&rooms={rooms}")
    assert r.status_code == 200, r.json
    return r.json


def hotel_block(found, name="Test Inn", check_in=None, check_out=None, guests=2, **extra):
    offer = next(o for o in found["offers"] if o["name"] == name)
    return {
        "searchId": found["searchId"],
        "offerId": offer["id"],
        "checkIn": iso(check_in or OUT_DAY),
        "checkOut": iso(check_out or OUT_DAY + timedelta(days=3)),
        "guests": guests,
        **extra,
    }


def checkout_body(**parts):
    body = {"name": "Ana Reyes", "email": "ana@example.com", "phone": "", "payment": TEST_CARD}
    body.update(parts)
    return body


def local_now() -> datetime:
    """Departure-local 'now' (UTC+8), the clock the app compares flight times against."""
    return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=8)


def free_seat(api, found, offer_id, zone="standard", position="window") -> str:
    """A seat code that the seat map says is free, so tests do not depend on the simulated fill."""
    m = api.get(f"/api/flights/seatmap?searchId={found['searchId']}&offerId={offer_id}").json
    return next(s["code"] for s in m["seats"] if not s["taken"] and s["zone"] == zone and s["position"] == position)
