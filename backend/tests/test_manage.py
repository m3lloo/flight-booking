"""After the booking: cancel and refunds, check-in, PDFs, reviews, accounts, alerts, admin, cron."""
from datetime import timedelta

from backend.app.extensions import db
from backend.app.models import Booking, BookingSeat, EmailLog, Flight, PriceAlert, utcnow

from .conftest import (
    OUT_DAY,
    TEST_CARD,
    checkout_body,
    flight_block,
    free_seat,
    hotel_block,
    local_now,
    search_flights,
    search_hotel,
    travellers,
)


def book_flight(api, number="PX 103", passengers=1, **extra):
    found = search_flights(api, passengers=passengers)
    body = checkout_body(flight=flight_block(found, passengers=passengers, pick=number, **extra))
    r = api.post("/api/checkout", body)
    assert r.status_code == 201, r.json
    return r.json


def move_flight(app, number, departs):
    with app.app_context():
        f = Flight.query.filter_by(flight_number=number).one()
        f.arrival_time = departs + (f.arrival_time - f.departure_time)
        f.departure_time = departs
        db.session.commit()


def age_booking(app, ref, hours):
    with app.app_context():
        b = Booking.query.filter_by(reference=ref).one()
        b.created_at = utcnow() - timedelta(hours=hours)
        db.session.commit()


def refund_for(api, ref):
    r = api.post(f"/api/bookings/{ref}/cancel-quote")
    assert r.status_code == 200
    return r.json


# ── Cancellation ─────────────────────────────────────────


def test_refund_tiers_follow_the_policy(api, app):
    ref = book_flight(api)["reference"]
    assert refund_for(api, ref)["percent"] == 100  # booked just now, a week-plus ahead

    age_booking(app, ref, hours=48)
    assert refund_for(api, ref)["percent"] == 80  # no longer fresh, more than 3 days out

    move_flight(app, "PX 103", local_now() + timedelta(hours=48))
    assert refund_for(api, ref)["percent"] == 50

    move_flight(app, "PX 103", local_now() + timedelta(hours=5))
    q = refund_for(api, ref)
    assert q["allowed"] and q["amount"] == 0

    move_flight(app, "PX 103", local_now() - timedelta(hours=1))
    assert refund_for(api, ref)["allowed"] is False
    assert api.post(f"/api/bookings/{ref}/cancel").status_code == 409


def test_cancel_refunds_restores_stock_and_frees_seats(api, app):
    found = search_flights(api, passengers=2)
    offer = next(o for o in found["offers"] if o["flightNumber"] == "PX 101")
    seat = [{"leg": "out", "passengerIndex": 0, "seat": free_seat(api, found, offer["id"])}]
    b = book_flight(api, number="PX 101", passengers=2, travellers=travellers(2), seats=seat)
    ref = b["reference"]
    with app.app_context():
        assert Flight.query.filter_by(flight_number="PX 101").one().seats_available == 3
    r = api.post(f"/api/bookings/{ref}/cancel")
    assert r.status_code == 200 and r.json["refund"] == b["totalPrice"]
    assert r.json["booking"]["status"] == "cancelled" and r.json["booking"]["paymentStatus"] == "refunded"
    with app.app_context():
        assert Flight.query.filter_by(flight_number="PX 101").one().seats_available == 5
        assert BookingSeat.query.count() == 0
    # The seat can be bought again.
    again = api.fresh()
    found = search_flights(again)
    ok = again.post("/api/checkout", checkout_body(flight=flight_block(found, travellers=travellers(1), seats=seat)))
    assert ok.status_code == 201
    # Cancelling twice is refused.
    assert api.post(f"/api/bookings/{ref}/cancel").status_code == 409


def test_strangers_cannot_manage_but_the_email_unlocks_it(api):
    ref = book_flight(api)["reference"]
    stranger = api.fresh()
    assert stranger.post(f"/api/bookings/{ref}/cancel").status_code == 404
    assert stranger.post(f"/api/bookings/{ref}/cancel", {"email": "wrong@example.com"}).status_code == 404
    assert stranger.post(f"/api/bookings/{ref}/cancel", {"email": "ANA@example.com"}).status_code == 200


def test_unpaid_booking_cancels_without_a_refund(api):
    found = search_flights(api)
    r = api.post("/api/checkout", checkout_body(flight=flight_block(found), payment={"method": "later"}))
    out = api.post(f"/api/bookings/{r.json['reference']}/cancel").json
    assert out["refund"] == 0 and out["booking"]["paymentStatus"] == "unpaid"


def test_admin_can_cancel_with_a_goodwill_refund(api, app):
    ref = book_flight(api)["reference"]
    move_flight(app, "PX 103", local_now() + timedelta(hours=5))  # policy would refund nothing
    boss = api.fresh()
    boss.signup("boss@example.com", "Boss")
    r = boss.post(f"/api/admin/bookings/{ref}/cancel", {"refundPercent": 100})
    assert r.status_code == 200 and r.json["refund"] == 2200


# ── Check-in ─────────────────────────────────────────────


def test_check_in_window_and_boarding_passes(api, app):
    found = search_flights(api, passengers=2)
    offer = next(o for o in found["offers"] if o["flightNumber"] == "PX 103")
    chosen = free_seat(api, found, offer["id"], position="aisle")
    b = book_flight(api, number="PX 103", passengers=2, travellers=travellers(2),
                    seats=[{"leg": "out", "passengerIndex": 0, "seat": chosen}])
    ref = b["reference"]
    # Far from departure: closed.
    closed = api.post(f"/api/bookings/{ref}/checkin", {"leg": "out"})
    assert closed.status_code == 409 and closed.json["error"]["code"] == "checkin_closed"

    move_flight(app, "PX 103", local_now() + timedelta(hours=10))
    detail = api.get(f"/api/bookings/{ref}").json
    assert detail["actions"]["canCheckIn"] is True
    done = api.post(f"/api/bookings/{ref}/checkin", {"leg": "out"})
    assert done.status_code == 200
    passes = done.json["boardingPasses"]
    assert len(passes) == 2 and passes[0]["seat"] == chosen
    assert passes[1]["seat"] != chosen and passes[0]["gate"] and passes[0]["boardingTime"]
    assert len({p["seat"] for p in passes}) == 2
    # Checking in again is harmless.
    assert api.post(f"/api/bookings/{ref}/checkin", {"leg": "out"}).status_code == 200
    pdf = api.post(f"/api/bookings/{ref}/boarding-pass", {"leg": "out"})
    assert pdf.status_code == 200 and pdf.data.startswith(b"%PDF")


def test_unpaid_bookings_cannot_check_in(api, app):
    found = search_flights(api)
    ref = api.post("/api/checkout", checkout_body(flight=flight_block(found, pick="PX 103"), payment={"method": "later"})).json["reference"]
    move_flight(app, "PX 103", local_now() + timedelta(hours=10))
    assert api.post(f"/api/bookings/{ref}/checkin", {"leg": "out"}).status_code == 409


def test_boarding_pass_needs_check_in_first(api):
    ref = book_flight(api)["reference"]
    assert api.post(f"/api/bookings/{ref}/boarding-pass", {}).status_code == 409


# ── Documents, email, changes ────────────────────────────


def test_eticket_pdf_and_email_log(api, app):
    ref = book_flight(api, extras=[{"code": "meal-veg", "passengerIndex": 0, "leg": "out"}])["reference"]
    pdf = api.post(f"/api/bookings/{ref}/ticket")
    assert pdf.status_code == 200 and pdf.data.startswith(b"%PDF") and pdf.mimetype == "application/pdf"
    assert api.fresh().post(f"/api/bookings/{ref}/ticket").status_code == 404
    assert api.fresh().post(f"/api/bookings/{ref}/ticket", {"email": "ana@example.com"}).status_code == 200
    with app.app_context():
        log = EmailLog.query.filter_by(kind="receipt").one()
        assert log.status == "skipped" and log.to_email == "ana@example.com"
    assert api.post(f"/api/bookings/{ref}/resend").json["status"] == "skipped"


def test_update_contact_and_traveller_details(api):
    b = book_flight(api, passengers=2, travellers=travellers(2))
    ref = b["reference"]
    r = api.patch(f"/api/bookings/{ref}", {"phone": "+63 917 000 0000", "travellers": [{"position": 1, "fullName": "Maria Santos", "passportNo": "p1234567"}]})
    assert r.status_code == 200
    assert r.json["guestPhone"] == "+63 917 000 0000"
    assert r.json["travellers"][1]["fullName"] == "Maria Santos" and r.json["travellers"][1]["passportNo"] == "P1234567"
    assert api.patch(f"/api/bookings/{ref}", {"travellers": [{"position": 0, "fullName": "X"}]}).status_code == 400


# ── Reviews ──────────────────────────────────────────────


def test_reviews_follow_the_stay(api, app):
    stays = search_hotel(api, OUT_DAY, OUT_DAY + timedelta(days=2))
    b = api.post("/api/checkout", checkout_body(hotel=hotel_block(stays, name="Big Inn", check_out=OUT_DAY + timedelta(days=2)))).json
    ref = b["reference"]
    assert b["actions"]["canReview"] is False
    assert api.post(f"/api/bookings/{ref}/review", {"rating": 5}).status_code == 409  # not stayed yet

    with app.app_context():
        row = Booking.query.filter_by(reference=ref).one()
        row.check_in, row.check_out = local_now().date() - timedelta(days=4), local_now().date() - timedelta(days=2)
        db.session.commit()
    assert api.get(f"/api/bookings/{ref}").json["actions"]["canReview"] is True
    assert api.post(f"/api/bookings/{ref}/review", {"rating": 9}).status_code == 400
    ok = api.post(f"/api/bookings/{ref}/review", {"rating": 4, "title": "Lovely", "body": "Quiet and clean."})
    assert ok.status_code == 201 and ok.json["booking"]["actions"]["hasReview"] is True
    assert api.post(f"/api/bookings/{ref}/review", {"rating": 5}).status_code == 409

    hotel_id = next(o["hotelId"] for o in search_hotel(api, OUT_DAY, OUT_DAY + timedelta(days=2))["offers"] if o["name"] == "Big Inn")
    summary = api.get(f"/api/hotels/{hotel_id}/reviews").json
    assert summary["rating"] == 4.0 and summary["count"] == 1 and summary["reviews"][0]["author"] == "Ana"
    again = search_hotel(api, OUT_DAY, OUT_DAY + timedelta(days=2))
    big = next(o for o in again["offers"] if o["name"] == "Big Inn")
    assert big["rating"] == 4.0 and big["reviewCount"] == 1


# ── Accounts ─────────────────────────────────────────────


def test_trips_follow_the_account(api):
    anon = book_flight(api)
    api.signup()  # a booking made in this browser before signing up joins the account
    trips = api.get("/api/account/trips").json["trips"]
    assert [t["reference"] for t in trips] == [anon["reference"]]

    other = api.fresh()
    other.signup("sam@example.com", "Sam")
    assert other.get("/api/account/trips").json["trips"] == []
    stolen = other.post("/api/account/claim", {"reference": anon["reference"], "email": "ana@example.com"})
    assert stolen.status_code == 409  # already held by Ana's account
    assert other.post("/api/account/claim", {"reference": anon["reference"], "email": "nope@example.com"}).status_code == 404

    loose = book_flight(api.fresh(), number="PX 101")  # a different, anonymous browser
    claimed = other.post("/api/account/claim", {"reference": loose["reference"], "email": "ana@example.com"})
    assert claimed.status_code == 200
    assert len(other.get("/api/account/trips").json["trips"]) == 1


def test_trips_need_sign_in(api):
    assert api.get("/api/account/trips").status_code == 401
    assert api.get("/api/account/loyalty").status_code == 401


def test_profile_and_password(api):
    api.signup()
    assert api.patch("/api/auth/profile", {"name": "Ana R."}).json["user"]["name"] == "Ana R."
    assert api.patch("/api/auth/profile", {"newPassword": "newpassword1", "currentPassword": "bad"}).status_code == 401
    assert api.patch("/api/auth/profile", {"newPassword": "short", "currentPassword": "longenough"}).status_code == 400
    assert api.patch("/api/auth/profile", {"newPassword": "newpassword1", "currentPassword": "longenough"}).status_code == 200
    again = api.fresh()
    assert again.post("/api/auth/login", {"email": "ana@example.com", "password": "newpassword1"}).status_code == 200


def test_saved_searches(api):
    api.signup()
    r = api.post("/api/account/searches", {"kind": "flight", "label": "Cebu run", "params": {"origin": "MNL", "destination": "CEB", "date": "2030-01-01", "evil": "x"}})
    assert r.status_code == 201 and "evil" not in r.json["params"]
    assert len(api.get("/api/account/searches").json["searches"]) == 1
    assert api.post("/api/account/searches", {"kind": "boat", "params": {"a": 1}}).status_code == 400
    assert api.post("/api/account/searches", {"kind": "flight", "params": {}}).status_code == 400
    sid = r.json["id"]
    assert api.delete(f"/api/account/searches/{sid}").status_code == 200
    assert api.delete(f"/api/account/searches/{sid}").status_code == 404


def test_price_alert_fires_when_the_price_is_at_target(api, app):
    api.signup()
    params = {"origin": "MNL", "destination": "CEB", "date": OUT_DAY.isoformat(), "passengers": "1", "cabin": "ECONOMY"}
    low = api.post("/api/account/alerts", {"kind": "flight", "label": "Manila to Cebu", "targetPrice": 1000, "params": params})
    assert low.status_code == 201 and low.json["lastPrice"] == 2000 and low.json["notifiedAt"] is None
    high = api.post("/api/account/alerts", {"kind": "flight", "label": "Manila to Cebu", "targetPrice": 2500, "params": params})
    assert high.json["notifiedAt"] is not None
    with app.app_context():
        assert EmailLog.query.filter_by(kind="alert").count() == 1
    # Raise the target above the price and the alert re-arms after the price is checked.
    assert api.post(f"/api/account/alerts/{low.json['id']}/check").json["notified"] is False
    assert api.patch(f"/api/account/alerts/{low.json['id']}", {"targetPrice": 3000}).status_code == 200
    assert api.post(f"/api/account/alerts/{low.json['id']}/check").json["notified"] is True
    assert api.post("/api/account/alerts", {"kind": "flight", "targetPrice": 0, "params": params}).status_code == 400
    with app.app_context():
        alert = db.session.get(PriceAlert, high.json["id"])
        assert alert.active


# ── Admin ────────────────────────────────────────────────


def test_admin_area_is_locked(api):
    assert api.get("/api/admin/stats").status_code == 401
    api.signup()
    assert api.get("/api/admin/stats").status_code == 403
    assert api.get("/api/admin/flights").status_code == 403


def test_admin_dashboard_and_crud(api):
    book_flight(api)
    boss = api.fresh()
    user = boss.signup("boss@example.com", "Boss")
    assert user["isAdmin"] is True

    stats = boss.get("/api/admin/stats?days=7").json
    assert stats["confirmed"] == 1 and stats["revenue"] == 2200 and len(stats["series"]) == 7
    assert stats["topRoutes"][0]["label"] == "MNL to CEB"

    schema = boss.get("/api/admin/schema").json
    assert {"flights", "hotels", "cars", "tours", "addons", "promos", "reviews", "users"} <= set(schema)
    assert any(f["name"] == "flightNumber" for f in schema["flights"]["fields"])

    created = boss.post("/api/admin/addons", {"code": "meal-test", "category": "meal", "name": "Test meal", "price": 123, "per": "item"})
    assert created.status_code == 201 and created.json["appliesTo"] == "flight,hotel,car,tour"
    dup = boss.post("/api/admin/addons", {"code": "meal-test", "category": "meal", "name": "Again", "price": 1, "per": "item"})
    assert dup.status_code == 409
    bad = boss.post("/api/admin/addons", {"code": "x", "category": "weird", "name": "n", "price": -1})
    assert bad.status_code == 400 and {"category", "price"} <= set(bad.json["error"]["fields"])
    updated = boss.put(f"/api/admin/addons/{created.json['id']}", {"price": 150})
    assert updated.json["price"] == 150 and updated.json["name"] == "Test meal"
    listing = boss.get("/api/admin/addons?q=meal-test").json
    assert listing["total"] == 1
    assert boss.delete(f"/api/admin/addons/{created.json['id']}").status_code == 200

    flights = boss.get("/api/admin/flights?q=PX 101").json
    flight_id = flights["items"][0]["id"]
    assert boss.put(f"/api/admin/flights/{flight_id}", {"seatsAvailable": 7, "origin": "mnl"}).json["origin"] == "MNL"
    booked = boss.get("/api/admin/bookings").json
    assert booked["total"] == 1 and booked["items"][0]["guestEmail"] == "ana@example.com"
    used = next(i for i in boss.get("/api/admin/flights?q=PX 103").json["items"])
    assert boss.delete(f"/api/admin/flights/{used['id']}").status_code == 409  # has a booking
    assert boss.get("/api/admin/nonsense").status_code == 404


def test_admin_points_adjustment_and_role_guard(api):
    api.signup()
    boss = api.fresh()
    boss.signup("boss@example.com", "Boss")
    users = boss.get("/api/admin/users").json["items"]
    ana = next(u for u in users if u["email"] == "ana@example.com")
    assert boss.post(f"/api/admin/users/{ana['id']}/points", {"points": 500, "note": "Welcome"}).json["balance"] == 500
    assert boss.post(f"/api/admin/users/{ana['id']}/points", {"points": -9999}).status_code == 409
    promoted = boss.put(f"/api/admin/users/{ana['id']}", {"role": "admin"})
    assert promoted.json["role"] == "admin"
    assert api.get("/api/admin/stats").status_code == 200


# ── Operations ───────────────────────────────────────────


def test_cron_requires_the_secret(api):
    assert api.get("/api/cron/maintenance").status_code == 403
    assert api.get("/api/cron/maintenance", ).status_code == 403
    r = api.c.get("/api/cron/maintenance", headers={"Authorization": "Bearer s3cret"})
    assert r.status_code == 200 and {"expired", "checked", "notified"} <= set(r.json)
    assert api.c.get("/api/cron/maintenance", headers={"Authorization": "Bearer wrong"}).status_code == 403


def test_health_reports_the_schema_version(api):
    body = api.get("/api/health").json
    assert body["schema"]["ok"] is True and body["status"] == "ok"


def test_meta_and_addon_catalogue(api):
    meta = api.get("/api/meta").json
    assert meta["payment"]["mode"] == "sandbox" and "suite" in meta["roomTypes"]
    addons = api.get("/api/addons").json["addons"]
    assert any(a["code"] == "meal-veg" and a["price"] == 280 for a in addons)
    promo = api.post("/api/promos/validate", {"code": "welcome10", "type": "flight", "amount": 10000})
    assert promo.json["discount"] == 1000
    assert api.post("/api/promos/validate", {"code": "NOPE", "type": "flight", "amount": 1}).status_code == 400
    assert TEST_CARD  # imported for completeness of the shared fixtures
