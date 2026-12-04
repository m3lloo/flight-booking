"""Seed data and business rules: add-ons, cars, tours, promo codes, room types, loyalty tiers.

``supabase_schema.txt`` seeds the same rows with ``ON CONFLICT DO NOTHING``; the test
``test_schema_file.py`` checks that every code here appears there.
"""
from __future__ import annotations

import re

# ── Room types: a price multiplier over the hotel's base rate, and how many guests fit ──
ROOM_TYPES: dict[str, dict] = {
    "standard": {"name": "Standard room", "capacity": 2, "multiplier": 1.0, "blurb": "Queen bed, city view"},
    "deluxe": {"name": "Deluxe room", "capacity": 3, "multiplier": 1.25, "blurb": "Larger room, high floor, a sofa bed"},
    "suite": {"name": "Suite", "capacity": 4, "multiplier": 1.8, "blurb": "Separate living area and lounge access"},
}

# ── Flights: seat map ──
SEAT_LETTERS = "ABCDEF"
SEAT_ROWS = 28
LEGROOM_ROWS = {1, 2, 3, 12, 13}  # front rows and the two exit rows
SEAT_PRICES = {
    # (zone, position) -> fee
    ("legroom", "window"): 500,
    ("legroom", "aisle"): 500,
    ("legroom", "middle"): 400,
    ("standard", "window"): 150,
    ("standard", "aisle"): 150,
    ("standard", "middle"): 0,
}

# ── Rules ──
BUNDLE_DISCOUNT = 0.05  # off flight + stay when both are in one booking
POINT_VALUE = 0.5  # pesos per redeemed point
POINTS_PER_PESOS = 100  # one point earned per this much paid
MAX_REDEEM_SHARE = 0.5  # at most half the bill can be paid with points
MAX_TOTAL_DISCOUNT = 0.30  # bundle + promo never take more than this share of the fare
PENDING_HOLD_HOURS = 24

LOYALTY_TIERS = [
    # name, lifetime points needed, earn multiplier
    ("Member", 0, 1.0),
    ("Silver", 5000, 1.25),
    ("Gold", 15000, 1.5),
]

# Approximate display rates from PHP, for the currency switcher only. Charges are always in PHP.
FX_RATES = {
    "PHP": 1.0,
    "USD": 0.0172,
    "SGD": 0.0228,
    "HKD": 0.134,
    "JPY": 2.62,
    "KRW": 24.2,
    "THB": 0.60,
    "MYR": 0.080,
    "EUR": 0.0158,
    "AUD": 0.0265,
}

# ── Add-ons ──
# (code, category, name, description, price, per, applies_to, max_qty, sort_order)
ADDONS: list[tuple] = [
    # Meals: per passenger, per leg
    ("meal-veg", "meal", "Vegetarian meal", "Plant-based hot meal with a drink.", 280, "item", "flight", 1, 10),
    ("meal-halal", "meal", "Halal meal", "Halal-certified hot meal with a drink.", 280, "item", "flight", 1, 11),
    ("meal-kids", "meal", "Kids meal", "Smaller portions, a juice box and a snack.", 220, "item", "flight", 1, 12),
    ("meal-hot", "meal", "Hot meal: chicken adobo", "Filipino-style adobo with rice and a drink.", 320, "item", "flight", 1, 13),
    ("meal-premium", "meal", "Premium meal and drink", "Chef's main, dessert and a drink of your choice.", 450, "item", "flight", 1, 14),
    # Baggage: per passenger, per leg
    ("bag-20", "baggage", "Extra bag, 20 kg", "One additional checked bag up to 20 kg.", 900, "item", "flight", 3, 20),
    ("bag-30", "baggage", "Extra bag, 30 kg", "One additional checked bag up to 30 kg.", 1300, "item", "flight", 3, 21),
    ("bag-40", "baggage", "Extra bag, 40 kg", "One additional checked bag up to 40 kg.", 1800, "item", "flight", 3, 22),
    ("bag-sport", "baggage", "Sports equipment", "Golf clubs, surfboard, bicycle or similar.", 1500, "item", "flight", 2, 23),
    # Flight comforts
    ("priority-boarding", "comfort", "Priority boarding", "Board in the first group.", 250, "item", "flight", 1, 30),
    ("lounge", "comfort", "Lounge access", "Airport lounge before departure, snacks included.", 1200, "item", "flight", 1, 31),
    # Insurance: priced per traveller
    ("ins-basic", "insurance", "Travel insurance, Basic", "Trip cancellation and delay cover up to PHP 50,000.", 350, "traveller", "flight,hotel,car,tour", 1, 40),
    ("ins-plus", "insurance", "Travel insurance, Plus", "Adds medical cover up to PHP 500,000 and lost luggage.", 690, "traveller", "flight,hotel,car,tour", 1, 41),
    # Transfers: per vehicle or per person
    ("transfer-sedan", "transfer", "Private transfer, sedan", "Door to door for up to 3 travellers.", 1100, "item", "flight,hotel", 2, 50),
    ("transfer-van", "transfer", "Private transfer, van", "Door to door for up to 7 travellers.", 1600, "item", "flight,hotel", 2, 51),
    ("transfer-shuttle", "transfer", "Shared shuttle", "Scheduled shared shuttle, priced per person.", 350, "traveller", "flight,hotel", 1, 52),
    # Hotel extras
    ("hotel-breakfast", "hotel", "Daily breakfast", "Breakfast buffet for every guest, every morning.", 450, "guest_night", "hotel", 1, 60),
    ("hotel-late-checkout", "hotel", "Late checkout, 4 pm", "Keep the room until 4 pm on your last day.", 800, "item", "hotel", 5, 61),
    ("hotel-early-checkin", "hotel", "Early check-in, 10 am", "Arrive early and go straight to the room.", 600, "item", "hotel", 5, 62),
    ("hotel-extra-bed", "hotel", "Extra bed", "A rollaway bed added to the room.", 500, "night", "hotel", 1, 63),
    # Car extras
    ("car-cdw", "car", "Collision damage waiver", "Reduces your excess to zero.", 550, "day", "car", 1, 70),
    ("car-gps", "car", "GPS navigation", "Portable navigation unit.", 250, "day", "car", 1, 71),
    ("car-child-seat", "car", "Child seat", "Fitted child seat, per seat per day.", 200, "day", "car", 3, 72),
    ("car-extra-driver", "car", "Additional driver", "Add a second named driver.", 300, "day", "car", 1, 73),
    ("car-wifi", "car", "Pocket wifi", "4G pocket wifi for the car and the trip.", 150, "day", "car", 1, 74),
    ("car-delivery", "car", "Delivery to your hotel", "We bring the car to you instead of the depot.", 500, "item", "car", 1, 75),
    # Tour extras
    ("tour-photos", "tour", "Photo package", "Professional photos of your group, delivered by email.", 800, "item", "tour", 1, 80),
    ("tour-lunch", "tour", "Lunch upgrade", "Sit-down local lunch for each traveller.", 450, "traveller", "tour", 1, 81),
    ("tour-private", "tour", "Private guide", "Your group only, with a dedicated guide.", 3500, "item", "tour", 1, 82),
]

# ── Promo codes ──
# (code, description, kind, value, min_spend, max_discount, applies_to, max_uses, per_email_limit)
PROMOS: list[tuple] = [
    ("WELCOME10", "10% off your first trip, up to PHP 1,500.", "percent", 10, 2000, 1500, "flight,hotel,car,tour", None, 1),
    ("PASAJE500", "PHP 500 off a booking of PHP 5,000 or more.", "fixed", 500, 5000, None, "flight,hotel,car,tour", None, 2),
    ("FLYSTAY", "Extra 7% off when you book a flight and a stay together.", "percent", 7, 6000, 2500, "bundle", None, 2),
    ("ROADTRIP", "PHP 300 off any car rental.", "fixed", 300, 1500, None, "car", None, 3),
    ("EXPLORE10", "10% off tours and activities.", "percent", 10, 1000, 1000, "tour", None, 3),
]

# ── Cars ──
# Per city: country and a price index relative to Manila.
_CAR_CITIES: dict[str, tuple[str, float]] = {
    "Manila": ("Philippines", 1.0),
    "Cebu": ("Philippines", 0.95),
    "Davao": ("Philippines", 0.9),
    "Singapore": ("Singapore", 2.6),
    "Hong Kong": ("Hong Kong", 2.4),
    "Tokyo": ("Japan", 2.2),
    "Kuala Lumpur": ("Malaysia", 0.95),
    "Bangkok": ("Thailand", 0.9),
}
# name, category, seats, bags, transmission, fuel, base price per day (PHP), units, features
_CAR_MODELS = [
    ("Toyota Wigo", "Economy", 4, 1, "Manual", "Petrol", 1500, 6, "Air conditioning, Bluetooth, Fuel efficient"),
    ("Toyota Vios", "Compact", 5, 2, "Automatic", "Petrol", 2100, 6, "Air conditioning, Bluetooth, Cruise control"),
    ("Toyota Fortuner", "SUV", 7, 4, "Automatic", "Diesel", 3900, 4, "Air conditioning, Bluetooth, Third row, Roof rails"),
    ("Toyota Hiace", "Van", 12, 6, "Manual", "Diesel", 4800, 3, "Air conditioning, Large luggage space, Rear air vents"),
]


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def build_cars() -> list[dict]:
    cars = []
    for city, (country, index) in _CAR_CITIES.items():
        for name, category, seats, bags, trans, fuel, price, units, features in _CAR_MODELS:
            cars.append(
                {
                    "code": f"car-{slug(city)}-{slug(name)}",
                    "name": name,
                    "category": category,
                    "city": city,
                    "country": country,
                    "seats": seats,
                    "bags": bags,
                    "transmission": trans,
                    "fuel": fuel,
                    "price_per_day": round(price * index / 50) * 50,
                    "units_available": units,
                    "features": features,
                    "description": f"{category} car for {city}, with free cancellation up to a day before pick-up.",
                }
            )
    return cars


CARS = build_cars()

# ── Tours ──
# city: [(name, category, hours, price, capacity, languages, meeting point, highlights, description)]
_TOURS: dict[str, list[tuple]] = {
    "Manila": [
        ("Intramuros walking tour", "Culture", 3, 1200, 20, "English, Filipino", "Fort Santiago gate", "Fort Santiago, San Agustin Church, Casa Manila", "Walk the walled city with a local guide and hear how Manila grew around it."),
        ("Taal Volcano day trip", "Adventure", 10, 3800, 14, "English", "Hotel pick-up", "Tagaytay ridge, Taal lake boat, Crater viewpoint", "Boat across Taal lake and hike to the crater rim with lunch on the ridge."),
        ("Manila Bay sunset cruise", "Water", 2.5, 2100, 40, "English, Filipino", "CCP Harbor Square", "Sunset views, Skyline from the water, Welcome drink", "Cruise the bay at golden hour with a drink in hand."),
    ],
    "Cebu": [
        ("Kawasan Falls canyoneering", "Adventure", 9, 3300, 16, "English, Cebuano", "Moalboal meeting point", "Canyon jumps, Kawasan falls, Lunch", "Jump, swim and slide down the canyon to the turquoise falls."),
        ("Cebu heritage and food trip", "Food", 4, 1600, 12, "English, Cebuano", "Magellan's Cross", "Basilica del Santo Nino, Lechon tasting, Old town", "Taste lechon and puso while visiting the island's oldest landmarks."),
        ("Mactan island hopping", "Water", 6, 2700, 24, "English", "Mactan marina", "Snorkelling, Sandbar, Grilled lunch", "Two islands, a sandbar and good snorkelling before a grilled lunch."),
    ],
    "Davao": [
        ("Philippine Eagle Center and Mt. Apo foothills", "Nature", 7, 2400, 14, "English, Filipino", "Hotel pick-up", "Eagle Center, Forest trail, Local lunch", "See the Philippine eagle up close and walk a forest trail."),
        ("Samal island hopping", "Water", 8, 3100, 20, "English", "Sasa wharf", "Hagimit falls, Snorkelling, Beach lunch", "Island hopping with a falls stop and a beach lunch."),
        ("Davao durian and chocolate trail", "Food", 4, 1500, 12, "English, Filipino", "Roxas Avenue", "Durian tasting, Chocolate farm, Fruit market", "Taste durian, pomelo and Davao's famous chocolate."),
    ],
    "Singapore": [
        ("Gardens by the Bay evening walk", "Nature", 3, 2100, 20, "English", "Flower Dome entrance", "Supertree Grove, Light show, Skyway", "Stroll the gardens as the Supertrees light up."),
        ("Hawker centre food crawl", "Food", 3.5, 2600, 10, "English", "Maxwell Food Centre", "Chicken rice, Satay, Kaya toast", "Four hawker stalls and the dishes worth queuing for."),
        ("Night Safari", "Nature", 4, 3300, 30, "English", "Mandai entrance", "Tram ride, Walking trails, Creatures of the night", "Meet nocturnal animals on a tram ride and walking trails."),
    ],
    "Hong Kong": [
        ("Victoria Peak and Peak Tram", "Culture", 3, 2400, 20, "English", "Central station exit J2", "Peak Tram, Sky Terrace, Harbour views", "Ride the historic tram to the best view of the harbour."),
        ("Dim sum and Sham Shui Po food walk", "Food", 3.5, 2800, 10, "English, Cantonese", "Sham Shui Po MTR exit A2", "Dim sum, Wonton noodles, Egg waffles", "Eat your way through one of Hong Kong's best food districts."),
        ("Lantau Island and Big Buddha", "Culture", 7, 3200, 25, "English", "Tung Chung station", "Ngong Ping cable car, Big Buddha, Tai O village", "Cable car, a 34-metre Buddha and the stilt houses of Tai O."),
    ],
    "Tokyo": [
        ("Asakusa and Ueno walking tour", "Culture", 3.5, 2900, 14, "English, Japanese", "Kaminarimon gate", "Senso-ji, Nakamise street, Ameyoko market", "Temples, snacks and old Tokyo on foot."),
        ("Tsukiji outer market food tour", "Food", 3, 3600, 8, "English", "Tsukijishijo station", "Tamagoyaki, Fresh seafood, Matcha stop", "Taste your way through the market with a guide who knows the stalls."),
        ("Mt. Fuji and Hakone day trip", "Adventure", 11, 7800, 20, "English", "Shinjuku station", "Lake Ashi cruise, Hakone ropeway, Fuji views", "Cruise Lake Ashi and ride the ropeway with views of Mt. Fuji."),
    ],
    "Kuala Lumpur": [
        ("Batu Caves and city highlights", "Culture", 5, 1700, 20, "English, Malay", "KL Sentral", "Batu Caves, Petronas photo stop, Chinatown", "Climb the 272 steps and see the city's landmarks."),
        ("Street food night tour", "Food", 3.5, 1900, 10, "English", "Jalan Alor entrance", "Satay, Char kway teow, Cendol", "Late-night eating along Jalan Alor and beyond."),
        ("KL Tower sky tour", "Culture", 2, 1300, 30, "English, Malay", "KL Tower lobby", "Sky deck, Sky box glass floor, City views", "Go up the tower for the whole skyline and step onto the glass box."),
    ],
    "Bangkok": [
        ("Grand Palace and temples", "Culture", 5, 2200, 18, "English, Thai", "Tha Chang pier", "Grand Palace, Wat Pho, Wat Arun", "Three of Bangkok's most important temples with a guide."),
        ("Floating market and Maeklong railway", "Culture", 8, 2400, 20, "English", "Hotel pick-up", "Damnoen Saduak, Maeklong market, Longtail boat", "A boat through the floating market and a train through a market stall row."),
        ("Bangkok street food by tuk-tuk", "Food", 3.5, 2900, 8, "English", "Phrom Phong station", "Pad thai, Mango sticky rice, Tuk-tuk ride", "Ride a tuk-tuk between five of the city's best street food stops."),
    ],
}


def build_tours() -> list[dict]:
    tours = []
    for city, items in _TOURS.items():
        country = _CAR_CITIES[city][0]
        for name, category, hours, price, cap, langs, meet, highlights, desc in items:
            tours.append(
                {
                    "code": f"tour-{slug(city)}-{slug(name)}"[:60],
                    "name": name,
                    "city": city,
                    "country": country,
                    "category": category,
                    "description": desc,
                    "highlights": highlights,
                    "duration_hours": hours,
                    "price_per_person": price,
                    "daily_capacity": cap,
                    "languages": langs,
                    "meeting_point": meet,
                }
            )
    return tours


TOURS = build_tours()


def addon_rows() -> list[dict]:
    keys = ("code", "category", "name", "description", "price", "per", "applies_to", "max_qty", "sort_order")
    return [dict(zip(keys, row, strict=True)) for row in ADDONS]


def promo_rows() -> list[dict]:
    keys = ("code", "description", "kind", "value", "min_spend", "max_discount", "applies_to", "max_uses", "per_email_limit")
    return [dict(zip(keys, row, strict=True)) for row in PROMOS]
