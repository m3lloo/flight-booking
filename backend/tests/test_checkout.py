"""Checkout: pricing, extras, seats, payments, promos, bundles, round trips and points."""
from datetime import timedelta

from backend.app.extensions import db
from backend.app.models import Booking, Flight, PromoCode, utcnow

from .conftest import (
    BACK_DAY,
    OUT_DAY,
    TEST_CARD,
    checkout_body,
    flight_block,
    free_seat,
    hotel_block,
    search_flights,
    search_hotel,
    travellers,
)


def seats_left(app, number="PX 101"):
    with app.app_context():
        return Flight.query.filter_by(flight_number=number).one().seats_available


def test_quote_prices_everything_on_the_server(api):
    found = search_flights(api, passengers=2)
    body = {
        "flight": flight_block(found, passengers=2, price=1),
        "extras": [
            {"code": "meal-veg", "passengerIndex": 0, "leg": "out"},
            {"code": "bag-20", "passengerIndex": 1, "leg": "out", "quantity": 2},
            {"code": "ins-basic"},
        ],
        "price": 1,
        "total": 1,
    }
    r = api.post("/api/checkout/quote", body)
    assert r.status_code == 200, r.json
    q = r.json
    # fare 2000 x 2, meal 280, bags 900 x 2, insurance 350 x 2 travellers
    assert q["subtotal"] == 4000 + 280 + 1800 + 700
    assert q["total"] == q["subtotal"]
    assert {line["kind"] for line in q["lines"]} == {"flight", "extra"}


def test_card_payment_confirms_and_stores_travellers_extras_and_seats(api, app):
    api.signup()
    found = search_flights(api, passengers=2)
    offer_id = flight_block(found)["offerId"]
    window = free_seat(api, found, offer_id, position="window")
    middle = free_seat(api, found, offer_id, position="middle")
    body = checkout_body(
        flight=flight_block(
            found, passengers=2, travellers=travellers(2),
            seats=[{"leg": "out", "passengerIndex": 0, "seat": window}, {"leg": "out", "passengerIndex": 1, "seat": middle}],
        ),
        extras=[{"code": "meal-halal", "passengerIndex": 1, "leg": "out"}],
    )
    r = api.post("/api/checkout", body)
    assert r.status_code == 201, r.json
    b = r.json
    assert b["status"] == "confirmed" and b["paymentStatus"] == "paid"
    assert [t["fullName"] for t in b["travellers"]] == ["Traveller Number0", "Traveller Number1"]
    assert {s["seat"] for s in b["seats"]} == {window, middle}
    assert b["payments"][0]["cardLast4"] == "4242" and "cardNumber" not in str(b["payments"])
    assert b["totalPrice"] == 2000 * 2 + 280 + 150  # a window seat costs 150; a standard middle seat is free
    assert seats_left(app) == 3


def test_seat_cannot_be_booked_twice(api):
    found = search_flights(api)
    chosen = free_seat(api, found, flight_block(found)["offerId"], position="aisle")
    seat = [{"leg": "out", "passengerIndex": 0, "seat": chosen}]
    first = api.post("/api/checkout", checkout_body(flight=flight_block(found, travellers=travellers(1), seats=seat)))
    assert first.status_code == 201
    other = api.fresh()
    found2 = search_flights(other)
    again = other.post("/api/checkout", checkout_body(flight=flight_block(found2, travellers=travellers(1), seats=seat)))
    assert again.status_code == 409 and again.json["error"]["code"] == "seat_taken"


def test_seat_map_marks_booked_seats_taken(api):
    found = search_flights(api)
    chosen = free_seat(api, found, flight_block(found)["offerId"], position="aisle")
    block = flight_block(found, travellers=travellers(1), seats=[{"leg": "out", "passengerIndex": 0, "seat": chosen}])
    api.post("/api/checkout", checkout_body(flight=block))
    m = api.get(f"/api/flights/seatmap?searchId={found['searchId']}&offerId={block['offerId']}").json
    seat = next(s for s in m["seats"] if s["code"] == chosen)
    assert seat["taken"] and len(m["seats"]) == 28 * 6
    legroom = next(s for s in m["seats"] if s["code"] == "1A")
    assert legroom["zone"] == "legroom" and legroom["price"] == 500


def test_declined_card_books_nothing_and_releases_stock(api, app):
    found = search_flights(api, passengers=2)
    bad = {"method": "card", "card": {"number": "4000 0000 0000 0002", "expiry": "12/99", "cvc": "123"}}
    r = api.post("/api/checkout", checkout_body(flight=flight_block(found, passengers=2), payment=bad))
    assert r.status_code == 402 and r.json["error"]["code"] == "payment_declined"
    assert seats_left(app) == 5
    with app.app_context():
        assert Booking.query.count() == 0


def test_real_card_numbers_are_rejected_in_sandbox(api):
    found = search_flights(api)
    real = {"method": "card", "card": {"number": "4111 1111 1111 1111", "expiry": "12/99", "cvc": "123"}}
    r = api.post("/api/checkout", checkout_body(flight=flight_block(found), payment=real))
    assert r.status_code == 400 and "test card" in r.json["error"]["message"]


def test_pay_later_holds_stock_then_expires(api, app):
    found = search_flights(api, passengers=2)
    r = api.post("/api/checkout", checkout_body(flight=flight_block(found, passengers=2), payment={"method": "later"}))
    assert r.status_code == 201 and r.json["status"] == "pending" and r.json["paymentDue"]
    assert seats_left(app) == 3
    ref = r.json["reference"]
    with app.app_context():
        b = Booking.query.filter_by(reference=ref).one()
        b.payment_due = utcnow() - timedelta(minutes=1)
        db.session.commit()
    # Any new order sweeps expired holds first.
    api.fresh().post("/api/checkout/quote", {"flight": flight_block(found)})
    from backend.app.services import checkout

    with app.app_context():
        assert checkout.expire_pending() == 1
    assert seats_left(app) == 5
    assert api.post(f"/api/bookings/{ref}/pay", {"payment": TEST_CARD}).status_code == 409


def test_pay_later_booking_can_be_paid(api):
    found = search_flights(api)
    ref = api.post("/api/checkout", checkout_body(flight=flight_block(found), payment={"method": "later"})).json["reference"]
    r = api.post(f"/api/bookings/{ref}/pay", {"payment": TEST_CARD})
    assert r.status_code == 200 and r.json["status"] == "confirmed" and r.json["paymentStatus"] == "paid"


def test_round_trip_prices_both_legs_and_checks_the_route(api):
    found = search_flights(api, round_trip=True)
    assert found["returnOffers"] and found["returnOffers"][0]["id"].startswith("r")
    r = api.post("/api/checkout", checkout_body(flight=flight_block(found, with_return=True)))
    assert r.status_code == 201 and r.json["totalPrice"] == 2000 + 2500
    assert r.json["returnItem"]["flightNumber"] == "PX 102"
    # Using an outbound flight as the "return" is refused.
    block = flight_block(found, with_return=True)
    block["returnOfferId"] = next(o["id"] for o in found["offers"] if o["flightNumber"] == "PX 103")
    bad = api.post("/api/checkout/quote", {"flight": block})
    assert bad.status_code == 400


def test_bundle_discount_and_promo(api):
    flights = search_flights(api, round_trip=True)
    stays = search_hotel(api, OUT_DAY, BACK_DAY, guests=2)
    cart = {
        "flight": flight_block(flights, with_return=True),
        "hotel": hotel_block(stays, name="Big Inn", check_in=OUT_DAY, check_out=BACK_DAY),
    }
    q = api.post("/api/checkout/quote", cart).json
    core = 2000 + 2500 + 2000 * 4
    assert q["type"] == "bundle" and q["coreTotal"] == core
    assert q["discount"] == round(core * 0.05, 2)
    with_promo = api.post("/api/checkout/quote", {**cart, "promoCode": "flystay"}).json
    assert with_promo["promo"]["code"] == "FLYSTAY"
    assert with_promo["discount"] > q["discount"]
    assert with_promo["discount"] <= core * 0.30
    # FLYSTAY is for bundles only.
    single = api.post("/api/checkout/quote", {"flight": flight_block(flights), "promoCode": "FLYSTAY"})
    assert single.status_code == 400 and "promoCode" in single.json["error"]["fields"]


def test_promo_percent_is_capped_and_needs_minimum_spend(api):
    found = search_flights(api, passengers=5)
    q = api.post("/api/checkout/quote", {"flight": flight_block(found, passengers=5, pick="PX 103"), "promoCode": "WELCOME10"}).json
    assert q["promo"]["discount"] == 1100  # 10% of 11,000
    small = search_flights(api)
    low = api.post("/api/checkout/quote", {"flight": {**flight_block(small), "passengers": 1}, "promoCode": "PASAJE500"})
    assert low.status_code == 400  # needs PHP 5,000


def test_promo_is_limited_per_email(api):
    found = search_flights(api, passengers=3)
    body = checkout_body(flight=flight_block(found, passengers=3, pick="PX 103"), promoCode="WELCOME10")
    assert api.post("/api/checkout", body).status_code == 201
    again = api.post("/api/checkout", body)
    assert again.status_code == 400 and "already used" in again.json["error"]["message"]
    other_email = api.post("/api/checkout", {**body, "email": "other@example.com"})
    assert other_email.status_code == 201


def test_promo_usage_cap(api, app):
    with app.app_context():
        db.session.add(PromoCode(code="ONCE", kind="fixed", value=100, max_uses=1, per_email_limit=5, applies_to="flight"))
        db.session.commit()
    found = search_flights(api, passengers=2)
    body = checkout_body(flight=flight_block(found, passengers=2, pick="PX 103"), promoCode="ONCE")
    assert api.post("/api/checkout", body).status_code == 201
    assert api.post("/api/checkout", body).status_code == 400


def test_points_are_earned_redeemed_and_restored_on_cancel(api):
    api.signup()
    found = search_flights(api, passengers=3)
    first = api.post("/api/checkout", checkout_body(flight=flight_block(found, passengers=3, pick="PX 103")))
    assert first.status_code == 201
    loyalty = api.get("/api/account/loyalty").json
    assert loyalty["balance"] == int(6600 / 100) and loyalty["tier"] == "Member"

    quote = api.post("/api/checkout/quote", {"flight": flight_block(found, pick="PX 103"), "redeemPoints": 40}).json
    assert quote["pointsRedeemed"] == 40 and quote["pointsValue"] == 20.0 and quote["total"] == 2200 - 20

    second = api.post("/api/checkout", checkout_body(flight=flight_block(found, pick="PX 103"), redeemPoints=40))
    assert second.status_code == 201
    after = api.get("/api/account/loyalty").json["balance"]
    assert after == 66 - 40 + int((2200 - 20) / 100)

    too_many = api.post("/api/checkout/quote", {"flight": flight_block(found), "redeemPoints": 99999})
    assert too_many.status_code == 409

    assert api.post(f"/api/bookings/{second.json['reference']}/cancel").status_code == 200
    assert api.get("/api/account/loyalty").json["balance"] == 66


def test_points_need_an_account(api):
    found = search_flights(api)
    r = api.post("/api/checkout/quote", {"flight": flight_block(found), "redeemPoints": 10})
    assert r.status_code == 401


def test_extras_are_validated(api):
    found = search_flights(api)
    f = flight_block(found)
    unknown = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "nope"}]})
    assert unknown.status_code == 400
    wrong_kind = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "hotel-breakfast"}]})
    assert wrong_kind.status_code == 400
    needs_target = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "meal-veg"}]})
    assert needs_target.status_code == 400
    no_return = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "meal-veg", "passengerIndex": 0, "leg": "ret"}]})
    assert no_return.status_code == 400
    two_plans = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "ins-basic"}, {"code": "ins-plus"}]})
    assert two_plans.status_code == 400
    too_many = api.post("/api/checkout/quote", {"flight": f, "extras": [{"code": "bag-20", "passengerIndex": 0, "leg": "out", "quantity": 9}]})
    assert too_many.status_code == 400


def test_traveller_details_are_validated(api):
    found = search_flights(api, passengers=2)
    wrong_count = api.post("/api/checkout/quote", {"flight": flight_block(found, passengers=2, travellers=travellers(1))})
    assert wrong_count.status_code == 400
    bad = api.post(
        "/api/checkout/quote",
        {"flight": flight_block(found, passengers=2, travellers=[{"fullName": "A"}, {"fullName": "Ok Name", "dateOfBirth": "2999-01-01"}])},
    )
    assert bad.status_code == 400
    assert {"traveller0.fullName", "traveller1.dateOfBirth"} <= set(bad.json["error"]["fields"])


def test_hotel_rooms_and_capacity(api):
    stays = search_hotel(api, OUT_DAY, OUT_DAY + timedelta(days=2), guests=5, rooms=3)
    base = {"hotel": hotel_block(stays, name="Big Inn", check_out=OUT_DAY + timedelta(days=2), guests=5, rooms=3, roomType="deluxe")}
    q = api.post("/api/checkout/quote", base).json
    assert q["coreTotal"] == 2000 * 1.25 * 2 * 3
    crowded = api.post("/api/checkout/quote", {"hotel": {**base["hotel"], "rooms": 1}})
    assert crowded.status_code == 400 and "sleeps 3" in crowded.json["error"]["message"]
    too_many_rooms = api.post("/api/checkout/quote", {"hotel": {**base["hotel"], "guests": 2, "rooms": 3}})
    assert too_many_rooms.status_code == 400


def test_hotel_availability_is_per_night(api):
    d = OUT_DAY
    stays = search_hotel(api, d + timedelta(days=5), d + timedelta(days=8))
    first = api.post("/api/checkout", checkout_body(hotel=hotel_block(stays, check_in=d + timedelta(days=5), check_out=d + timedelta(days=8))))
    assert first.status_code == 201
    # Overlapping nights: sold out. The hotel has a single room.
    overlap = search_hotel(api, d + timedelta(days=7), d + timedelta(days=9))
    assert all(o["name"] != "Test Inn" for o in overlap["offers"])
    # Same checkout day as the earlier check-out: free.
    adjacent = search_hotel(api, d + timedelta(days=8), d + timedelta(days=10))
    assert any(o["name"] == "Test Inn" for o in adjacent["offers"])
    block = hotel_block(adjacent, check_in=d + timedelta(days=8), check_out=d + timedelta(days=10))
    assert api.post("/api/checkout", checkout_body(hotel=block)).status_code == 201
    # A direct attempt on the taken nights is refused even with a stale search.
    stale = {**hotel_block(stays), "checkIn": (d + timedelta(days=6)).isoformat(), "checkOut": (d + timedelta(days=7)).isoformat()}
    r = api.post("/api/checkout", checkout_body(hotel=stale))
    assert r.status_code == 409 and r.json["error"]["code"] == "sold_out"


def test_cancelling_a_stay_frees_the_nights(api):
    d = OUT_DAY + timedelta(days=20)
    stays = search_hotel(api, d, d + timedelta(days=2))
    ref = api.post("/api/checkout", checkout_body(hotel=hotel_block(stays, check_in=d, check_out=d + timedelta(days=2)))).json["reference"]
    assert all(o["name"] != "Test Inn" for o in search_hotel(api, d, d + timedelta(days=2))["offers"])
    cancelled = api.post(f"/api/bookings/{ref}/cancel")
    assert cancelled.status_code == 200 and cancelled.json["refund"] == 6000
    assert any(o["name"] == "Test Inn" for o in search_hotel(api, d, d + timedelta(days=2))["offers"])


def test_car_booking_respects_fleet_size(api):
    d = OUT_DAY
    r = api.get(f"/api/cars/search?city=Cebu&pickupDate={d}&dropoffDate={d + timedelta(days=3)}")
    assert r.status_code == 200 and r.json["offers"]
    van = next(o for o in r.json["offers"] if o["category"] == "Van")
    body = checkout_body(
        car={"searchId": r.json["searchId"], "offerId": van["id"], "pickupDate": str(d), "dropoffDate": str(d + timedelta(days=3))},
        extras=[{"code": "car-cdw"}, {"code": "car-child-seat", "quantity": 2}],
    )
    q = api.post("/api/checkout/quote", body).json
    assert q["subtotal"] == van["pricePerDay"] * 3 + 550 * 3 + 200 * 2 * 3
    for _ in range(van["unitsLeft"]):
        assert api.post("/api/checkout", body).status_code == 201
    full = api.post("/api/checkout", body)
    assert full.status_code == 409


def test_tour_booking_respects_daily_capacity(api):
    d = OUT_DAY
    r = api.get(f"/api/tours/search?city=Cebu&date={d}&participants=2")
    tour = next(o for o in r.json["offers"] if o["spotsLeft"] == 12)
    body = checkout_body(tour={"searchId": r.json["searchId"], "offerId": tour["id"], "date": str(d), "participants": 7})
    assert api.post("/api/checkout", body).status_code == 201
    assert api.post("/api/checkout", body).status_code == 409
    left = api.get(f"/api/tours/search?city=Cebu&date={d}&participants=6").json["offers"]
    assert all(o["id"] != tour["id"] for o in left)


def test_cart_combinations_are_limited(api):
    found = search_flights(api)
    d = OUT_DAY
    cars = api.get(f"/api/cars/search?city=Cebu&pickupDate={d}&dropoffDate={d}").json
    r = api.post(
        "/api/checkout/quote",
        {
            "flight": flight_block(found),
            "car": {"searchId": cars["searchId"], "offerId": cars["offers"][0]["id"], "pickupDate": str(d), "dropoffDate": str(d)},
        },
    )
    assert r.status_code == 400
    assert api.post("/api/checkout/quote", {}).status_code == 400


def test_legacy_endpoints_still_work(api):
    found = search_flights(api, passengers=2)
    offer = next(o for o in found["offers"] if o["flightNumber"] == "PX 103")
    r = api.post("/api/flights/book", {"name": "Ana Reyes", "email": "ana@example.com", "searchId": found["searchId"], "offerId": offer["id"], "passengers": 2, "payment": TEST_CARD})
    assert r.status_code == 201 and r.json["type"] == "flight" and r.json["totalPrice"] == 4400
