from datetime import date, timedelta

import pytest

from backend.app import create_app
from backend.app.cli import ROUTES
from backend.app.extensions import db
from backend.app.models import Flight, Hotel

H = {"X-Requested-With": "pasaje"}


@pytest.fixture()
def client(tmp_path):
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 't.db'}",
            "AMADEUS_API_KEY": "",
            "AMADEUS_API_SECRET": "",
            "RATE_LIMIT_MAX": 1000,
        }
    )
    with app.app_context():
        from datetime import datetime

        day = datetime.combine(date.today() + timedelta(days=3), datetime.min.time())
        o, oc, d, dc, mins, airline, code, price = ROUTES[0]
        db.session.add(
            Flight(
                flight_number=f"{code} 101", airline=airline, origin=o, destination=d,
                origin_city=oc, destination_city=dc, departure_time=day + timedelta(hours=6),
                arrival_time=day + timedelta(hours=7), price=price, seats_available=2,
            )
        )
        db.session.add(
            Hotel(name="Test Inn", city="Cebu", country="PH", stars=3,
                  price_per_night=3000, amenities="wifi, pool", rooms_available=1)
        )
        db.session.commit()
    return app.test_client()


def flight_query():
    return f"/api/flights/search?origin=MNL&destination=CEB&date={(date.today() + timedelta(days=3)).isoformat()}&passengers=2"


def guest(**extra):
    return {"name": "Ana Reyes", "email": "ana@example.com", "phone": "", **extra}


def test_write_requires_header(client):
    assert client.post("/api/auth/login", json={}).status_code == 403


def test_search_validates_input(client):
    r = client.get("/api/flights/search?origin=MN&destination=CEB&date=2030-01-01")
    assert r.status_code == 400 and r.json["error"]["fields"]["origin"] == "invalid"


def test_flight_booking_prices_server_side_and_blocks_oversell(client):
    found = client.get(flight_query()).json
    assert found["offers"], found
    offer = found["offers"][0]
    body = guest(searchId=found["searchId"], offerId=offer["id"], passengers=2, price=1)
    r = client.post("/api/flights/book", json=body, headers=H)
    assert r.status_code == 201
    assert r.json["totalPrice"] == offer["price"] * 2
    again = client.post("/api/flights/book", json=body, headers=H)
    assert again.status_code == 409 and again.json["error"]["code"] == "sold_out"


def test_booking_visible_to_owner_and_lookup_needs_email(client):
    found = client.get(flight_query()).json
    body = guest(searchId=found["searchId"], offerId=found["offers"][0]["id"], passengers=1)
    ref = client.post("/api/flights/book", json=body, headers=H).json["reference"]
    assert client.get(f"/api/bookings/{ref}").status_code == 200
    stranger = client.application.test_client()
    assert stranger.get(f"/api/bookings/{ref}").status_code == 404
    bad = stranger.post("/api/bookings/lookup", json={"reference": ref, "email": "x@y.co"}, headers=H)
    assert bad.status_code == 404
    ok = stranger.post("/api/bookings/lookup", json={"reference": ref, "email": "ANA@example.com"}, headers=H)
    assert ok.status_code == 200


def test_hotel_booking(client):
    q = (date.today() + timedelta(days=5)).isoformat()
    out = (date.today() + timedelta(days=8)).isoformat()
    found = client.get(f"/api/hotels/search?city=Cebu&checkIn={q}&checkOut={out}&guests=2").json
    body = guest(searchId=found["searchId"], offerId=found["offers"][0]["id"], guests=2, checkIn=q, checkOut=out)
    r = client.post("/api/hotels/book", json=body, headers=H)
    assert r.status_code == 201 and r.json["totalPrice"] == 9000


def test_auth_roundtrip(client):
    r = client.post("/api/auth/signup", json={"name": "A", "email": "a@b.co", "password": "longenough"}, headers=H)
    assert r.status_code == 201
    assert client.get("/api/auth/me").json["user"]["email"] == "a@b.co"
    client.post("/api/auth/logout", headers=H)
    assert client.get("/api/auth/me").json["user"] is None
    bad = client.post("/api/auth/login", json={"email": "a@b.co", "password": "wrongwrong"}, headers=H)
    assert bad.status_code == 401
    dup = client.post("/api/auth/signup", json={"email": "a@b.co", "password": "longenough"}, headers=H)
    assert dup.status_code == 409
