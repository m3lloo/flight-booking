from wtforms.validators import (
    DataRequired,
    Email,
    Length,
    Optional,
    NumberRange,
)
from wtforms import IntegerField, StringField, DateField
from flask_wtf import FlaskForm
from flask import (
    Flask,
    render_template,
    request,
    redirect,
    url_for,
    flash,
    session,
    abort,
)
from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate
from datetime import datetime, timedelta
import os
import random
import string
import re
import uuid
import json
from threading import Lock

from dotenv import load_dotenv
from urllib.parse import urlparse
from flask_session import Session
import redis as redis_py
from werkzeug.security import generate_password_hash, check_password_hash

# --- Inlined amadeus.py ---
import time
import requests
import logging
from sqlalchemy.exc import IntegrityError, SQLAlchemyError


class AmadeusClientError(Exception):
    pass


class AmadeusClient:
    """Minimal Amadeus API client for Flight Offers Search."""

    def __init__(self):
        # Use environment variables or replace these with your actual keys for testing
        self.api_key = os.getenv("AMADEUS_API_KEY", "YOUR_API_KEY")
        self.api_secret = os.getenv("AMADEUS_API_SECRET", "YOUR_API_SECRET")

        self.token_url = "https://test.api.amadeus.com/v1/security/oauth2/token"
        self.flight_offers_search_url = (
            "https://test.api.amadeus.com/v2/shopping/flight-offers"
        )

        if not self.api_key or not self.api_secret:
            raise AmadeusClientError(
                "Missing AMADEUS_API_KEY / AMADEUS_API_SECRET")

        self._access_token = None
        self._expires_at = 0

    def _get_access_token(self) -> str:
        if self._access_token and time.time() < (self._expires_at - 30):
            return self._access_token

        payload = {
            "grant_type": "client_credentials",
            "client_id": self.api_key,
            "client_secret": self.api_secret,
        }

        resp = requests.post(self.token_url, data=payload, timeout=20)
        if resp.status_code >= 400:
            logging.error(
                "Amadeus: token request failed (%s): %s",
                resp.status_code,
                resp.text,
            )
            raise AmadeusClientError(
                "Token request failed (%s): %s" % (resp.status_code, resp.text)
            )

        data = resp.json()
        self._access_token = data.get("access_token")
        self._expires_at = time.time() + int(data.get("expires_in", 1800))
        expires_in = data.get("expires_in")
        logging.info(
            "Amadeus: access token obtained, expires_in=%s", expires_in)
        return self._access_token

    def search_flight_offers(
        self,
        origin: str,
        destination: str,
        departure_date: str,
        adults: int = 1,
        cabin: str = "ECONOMY",
        currency: str = "PHP",
        max_results: int = 10,
    ):
        token = self._get_access_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

        # CONSTRUCT THE CORRECT JSON BODY
        body = {
            "currencyCode": currency,
            "originDestinations": [
                {
                    "id": "1",
                    "originLocationCode": origin.upper(),
                    "destinationLocationCode": destination.upper(),
                    "departureDateTimeRange": {
                        "date": departure_date  # Format: YYYY-MM-DD
                    },
                }
            ],
            "travelers": [
                {"id": str(i + 1), "travelerType": "ADULT"} for i in range(adults)
            ],
            "sources": ["GDS"],
            "searchCriteria": {
                "maxFlightOffers": max_results,
                "flightFilters": {
                    "cabinRestrictions": [
                        {
                            "cabin": cabin.upper(),
                            "originDestinationIds": ["1"],
                        }
                    ]
                },
            },
        }

        resp = requests.post(
            self.flight_offers_search_url,
            headers=headers,
            json=body,
            timeout=30,
        )

        if resp.status_code >= 400:
            logging.error(
                "Amadeus: flight search failed (%s): %s",
                resp.status_code,
                resp.text,
            )
            raise AmadeusClientError(
                "Flight search failed (%s): %s" % (resp.status_code, resp.text)
            )

        data = resp.json()
        offers = data.get("data", [])
        # Debug logging to confirm payload and parsing
        logging.info("Amadeus: offers returned: %d", len(offers))
        if offers:
            first = offers[0]
            price_total = first.get("price", {}).get("total")
            iata = None
            try:
                iata = first["itineraries"][0]["segments"][0]["departure"]["iataCode"]
            except Exception:
                pass
                logging.info(
                    "Amadeus: first offer price.total=%s", price_total)
                logging.info("Amadeus: dep.iataCode=%s", iata)
        return offers

    def search_hotel_offers(
        self,
        city_code: str,
        check_in: str = None,
        check_out: str = None,
        guests: int = 1,
        currency: str = "PHP",
        max_results: int = 20,
    ):
        token = self._get_access_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

        # Amadeus hotel endpoints vary; try a simple GET with query params
        params = {"cityCode": city_code, "page[limit]": max_results}
        if check_in:
            params["checkInDate"] = check_in
        if check_out:
            params["checkOutDate"] = check_out

        url = "https://test.api.amadeus.com/v2/shopping/hotel-offers"
        resp = requests.get(url, headers=headers, params=params, timeout=20)

        if resp.status_code >= 400:
            logging.error("Amadeus: hotel search failed (%s): %s",
                          resp.status_code, resp.text)
            raise AmadeusClientError(
                "Hotel search failed (%s): %s" % (resp.status_code, resp.text))

        data = resp.json()
        offers = data.get("data", [])
        logging.info("Amadeus: hotel offers returned: %d", len(offers))
        return offers


def map_offers_to_ui_fields(offers, passengers: int):
    """Convert Amadeus offer objects into the UI template fields."""
    mapped = []

    for i, offer in enumerate(offers or []):
        try:
            # Get the first itinerary and its first/last segments
            itinerary = offer["itineraries"][0]
            first_seg = itinerary["segments"][0]
            last_seg = itinerary["segments"][-1]

            origin = first_seg["departure"]["iataCode"]
            destination = last_seg["arrival"]["iataCode"]

            dep_time_str = first_seg["departure"]["at"]
            arr_time_str = last_seg["arrival"]["at"]

            # Parse ISO timestamps (handling different Python version formats)
            dep_dt = datetime.fromisoformat(
                dep_time_str.replace("Z", "+00:00")
            ).replace(tzinfo=None)
            arr_dt = datetime.fromisoformat(
                arr_time_str.replace("Z", "+00:00")
            ).replace(tzinfo=None)

            # Price processing
            price_block = offer.get("price", {})
            price_total = float(price_block.get("total", 0) or 0)

            # Amadeus typically returns `price.total` as the total for all travelers
            # when the request includes `travelers` > 1.
            # Our UI pricing is per passenger.
            per_pax = price_total / max(1, passengers)

            airline_code = first_seg.get("carrierCode", "Unknown")
            flight_num = first_seg.get("number", "N/A")

            # Create a simple object for the UI to consume
            cabin_str = (
                offer["travelerPricings"][0]["fareDetailsBySegment"][0]["cabin"]
            ).capitalize()
            mapped.append(
                type(
                    "UIFlight",
                    (),
                    {
                        "id": 10000 + i,
                        "flight_number": f"{airline_code} {flight_num}",
                        "airline": airline_code,
                        "origin": origin,
                        "destination": destination,
                        "origin_city": origin,
                        "destination_city": destination,
                        "departure_time": dep_dt,
                        "arrival_time": arr_dt,
                        "price": per_pax,
                        # No reliable seat-availability field is mapped
                        # from Amadeus here.
                        # Showing a hard-coded number is misleading,
                        # so we omit it.
                        "seats_available": None,
                        "flight_class": cabin_str,
                    },
                )
            )
        except (KeyError, IndexError, ValueError) as e:
            app.logger.warning(
                "Skipping offer %d due to parsing error: %s", i, e)
            continue

    return mapped


def map_hotels_to_ui_fields(offers, guests: int):
    mapped = []
    for i, offer in enumerate(offers or []):
        try:
            hotel = offer.get("hotel", {}) if isinstance(offer, dict) else {}
            name = hotel.get("name") or offer.get("name") or f"Hotel {i}"
            city = hotel.get("cityCode") or hotel.get(
                "address", {}).get("city") or ""
            country = hotel.get("countryCode") or hotel.get(
                "address", {}).get("countryName") or ""
            price = None
            try:
                price = float(offer.get("offers", [])[0].get(
                    "price", {}).get("total", 0) or 0)
            except Exception:
                pass

            mapped.append(
                type(
                    "UIHotel",
                    (),
                    {
                        "id": 20000 + i,
                        "name": name,
                        "city": city,
                        "country": country,
                        "stars": hotel.get("rating") or 3,
                        "price_per_night": price or 0.0,
                        "description": hotel.get("description") or "",
                        "amenities": ", ".join(hotel.get("amenities", []) if isinstance(hotel.get("amenities", []), list) else []),
                        "rooms_available": None,
                        "image_placeholder": None,
                    },
                )
            )
        except Exception:
            app.logger.exception("Failed to map hotel offer %s", i)
            continue
    return mapped


# --- Inlined app_forms.py ---


class BaseBookingForm(FlaskForm):
    name = StringField("name", validators=[
                       DataRequired(), Length(min=2, max=200)])
    email = StringField("email", validators=[
                        DataRequired(), Email(), Length(max=200)])
    phone = StringField("phone", validators=[Optional(), Length(max=30)])
    guests = IntegerField(
        "guests", validators=[DataRequired(), NumberRange(min=1, max=20)]
    )


class FlightBookingForm(BaseBookingForm):
    passengers = IntegerField(
        "passengers", validators=[DataRequired(), NumberRange(min=1, max=10)]
    )


class HotelBookingForm(BaseBookingForm):
    check_in = DateField("check_in", validators=[Optional()])
    check_out = DateField("check_out", validators=[Optional()])


app = Flask(__name__)

# Load local environment variables early so DATABASE_URL can come from .env.
load_dotenv()

app.secret_key = os.getenv(
    "FLASK_SECRET_KEY", "dev-secret-key-change-in-production")

app.config["WTF_CSRF_ENABLED"] = True

# Expect a DATABASE_URL for Supabase/PostgreSQL. Fail early if missing.
db_url = os.getenv("POSTGRES_URL")
if not db_url:
    # Don't fail import in serverless environments (Vercel). Use a local
    # SQLite fallback for development / simple deployments. This is NOT
    # suitable for production; set `DATABASE_URL` in platform secrets.
    fallback = os.getenv("SQLITE_FALLBACK", "sqlite:///./dev.db")
    db_url = fallback
    try:
        app.logger.warning(
            "DATABASE_URL not set; falling back to SQLite (%s).",
            fallback,
        )
    except Exception:
        pass

# Normalize common URL forms: SQLAlchemy prefers 'postgresql://'
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql://", 1)

# If connecting to Supabase, ensure SSL is required (Supabase requires TLS).
try:
    p = urlparse(db_url)
    if "supabase.co" in (p.netloc or "") and "sslmode" not in (p.query or ""):
        if p.query:
            db_url = db_url + "&sslmode=require"
        else:
            db_url = db_url + "?sslmode=require"
except Exception:
    # Fall back to the provided URL if parsing fails.
    pass

app.config["SQLALCHEMY_DATABASE_URI"] = db_url
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False


db = SQLAlchemy(app)
migrate = Migrate(app, db)

# Configure Redis-backed server-side sessions/cache when REDIS_URL is provided
REDIS_URL = os.getenv("REDIS_URL")
redis_client = None
if REDIS_URL:
    try:
        redis_client = redis_py.from_url(REDIS_URL)
        app.config["SESSION_TYPE"] = "redis"
        app.config["SESSION_REDIS"] = redis_client
        app.config["SESSION_PERMANENT"] = False
        Session(app)
        app.logger.info("Configured Redis-backed sessions")
    except Exception:
        app.logger.exception(
            "Failed to configure Redis sessions; continuing without Redis")
        redis_client = None


# ─── MODELS ────────────────────────────────────────────────────────────────────


class Flight(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    flight_number = db.Column(db.String(10), nullable=False)
    airline = db.Column(db.String(100), nullable=False)
    origin = db.Column(db.String(3), nullable=False)
    destination = db.Column(db.String(3), nullable=False)
    origin_city = db.Column(db.String(100))
    destination_city = db.Column(db.String(100))
    departure_time = db.Column(db.DateTime, nullable=False)
    arrival_time = db.Column(db.DateTime, nullable=False)
    price = db.Column(db.Float, nullable=False)
    seats_available = db.Column(db.Integer, default=100)
    flight_class = db.Column(db.String(20), default="Economy")


class Hotel(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    country = db.Column(db.String(100), nullable=False)
    stars = db.Column(db.Integer, default=3)
    price_per_night = db.Column(db.Float, nullable=False)
    description = db.Column(db.Text)
    amenities = db.Column(db.Text)
    rooms_available = db.Column(db.Integer, default=20)
    image_placeholder = db.Column(db.String(50))


class Booking(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    reference = db.Column(db.String(10), unique=True, nullable=False)
    booking_type = db.Column(db.String(20), nullable=False)

    flight_id = db.Column(
        db.Integer,
        db.ForeignKey("flight.id", ondelete="RESTRICT"),
        nullable=True,
    )
    hotel_id = db.Column(
        db.Integer,
        db.ForeignKey("hotel.id", ondelete="RESTRICT"),
        nullable=True,
    )

    flight = db.relationship(
        "Flight",
        backref=db.backref("bookings", lazy=True),
        foreign_keys=[flight_id],
    )
    hotel = db.relationship(
        "Hotel",
        backref=db.backref("bookings", lazy=True),
        foreign_keys=[hotel_id],
    )

    guest_name = db.Column(db.String(200), nullable=False)
    guest_email = db.Column(db.String(200), nullable=False)
    guest_phone = db.Column(db.String(30))
    passengers = db.Column(db.Integer, default=1)
    check_in = db.Column(db.Date)
    check_out = db.Column(db.Date)
    total_price = db.Column(db.Float, nullable=False)
    status = db.Column(db.String(20), default="confirmed")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    __table_args__ = (
        db.CheckConstraint(
            "booking_type IN ('flight','hotel')", name="ck_booking_type"
        ),
        db.CheckConstraint(
            (
                "(flight_id IS NOT NULL AND hotel_id IS NULL) OR "
                "(flight_id IS NULL AND hotel_id IS NOT NULL)"
            ),
            name="ck_booking_one_source",
        ),
    )


class AmadeusCache(db.Model):
    """Server-side cache for Amadeus search payloads to avoid large client-side
    sessions (cookies) and to provide short-lived storage for booking flows.
    """

    id = db.Column(db.String(36), primary_key=True)
    payload = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)

    def is_expired(self):
        return datetime.utcnow() >= self.expires_at


# Very small in-process rate limiter (per-IP). Not suitable for multi-worker
# production, but useful as a basic protection until a proper upstream rate
# limiter (e.g., Cloudflare, Gunicorn middleware, or Redis-backed limiter)
# is added.
_rl_lock = Lock()
_rate_limits = {}  # ip -> [(timestamp), ...]
RATE_LIMIT_MAX = int(os.getenv("RATE_LIMIT_MAX", "30"))
RATE_LIMIT_PERIOD = int(os.getenv("RATE_LIMIT_PERIOD", "60"))


def is_rate_limited(ip: str) -> bool:
    now = datetime.utcnow().timestamp()
    with _rl_lock:
        arr = _rate_limits.get(ip, [])
        # drop old entries
        arr = [t for t in arr if now - t < RATE_LIMIT_PERIOD]
        if len(arr) >= RATE_LIMIT_MAX:
            _rate_limits[ip] = arr
            return True
        arr.append(now)
        _rate_limits[ip] = arr
        return False


# ─── HELPERS ───────────────────────────────────────────────────────────────────


def gen_ref():
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=8))


def serialize_ui_flight(f):
    """Convert a UIFlight object to a JSON-serializable dict for session storage."""
    return {
        "id": f.id,
        "flight_number": f.flight_number,
        "airline": f.airline,
        "origin": f.origin,
        "destination": f.destination,
        "origin_city": f.origin_city,
        "destination_city": f.destination_city,
        "departure_time": f.departure_time.isoformat(),
        "arrival_time": f.arrival_time.isoformat(),
        "price": f.price,
        "seats_available": f.seats_available,
        "flight_class": f.flight_class,
    }


def deserialize_ui_flight(d):
    """Reconstruct a UIFlight-like object from a session dict."""
    return type(
        "UIFlight",
        (),
        {
            "id": d["id"],
            "flight_number": d["flight_number"],
            "airline": d["airline"],
            "origin": d["origin"],
            "destination": d["destination"],
            "origin_city": d["origin_city"],
            "destination_city": d["destination_city"],
            "departure_time": datetime.fromisoformat(d["departure_time"]),
            "arrival_time": datetime.fromisoformat(d["arrival_time"]),
            "price": d["price"],
            "seats_available": d["seats_available"],
            "flight_class": d["flight_class"],
        },
    )


def save_amadeus_cache(data, ttl_seconds=1200):
    cache_id = str(uuid.uuid4())
    payload = json.dumps(data, default=str)
    if redis_client:
        try:
            redis_client.setex(f"amadeus:{cache_id}", ttl_seconds, payload)
            return cache_id
        except Exception:
            app.logger.exception(
                "Failed to write amadeus cache to Redis, falling back to DB")

    expires = datetime.utcnow() + timedelta(seconds=ttl_seconds)
    ac = AmadeusCache(id=cache_id, payload=payload, expires_at=expires)
    try:
        with db.session.begin():
            db.session.add(ac)
        return cache_id
    except Exception:
        db.session.rollback()
        app.logger.exception("Failed to persist Amadeus cache to DB")
        return None


def load_amadeus_cache(cache_id):
    if not cache_id:
        return None
    if redis_client:
        try:
            val = redis_client.get(f"amadeus:{cache_id}")
            if val:
                return json.loads(val)
        except Exception:
            app.logger.exception(
                "Failed to read amadeus cache from Redis, falling back to DB")

    try:
        ac = db.session.get(AmadeusCache, cache_id)
        if ac and not ac.is_expired():
            return json.loads(ac.payload)
    except Exception:
        db.session.rollback()
        app.logger.exception("Failed to read amadeus cache from DB")
    return None


# -- Database utilities -----------------------------------------------------
def ensure_tables_exist():
    """Inspect the connected database for required tables and create them
    if any are missing. This is safe to call on startup or on-demand.
    """
    try:
        from sqlalchemy import inspect as _inspect

        inspector = _inspect(db.engine)
        existing = set(inspector.get_table_names())
        required = {"flight", "hotel", "booking"}
        missing = required - existing
        if missing:
            app.logger.info(
                "Missing tables detected: %s. Creating tables...", missing)
            db.create_all()
            app.logger.info("Database tables created.")
            return True
        app.logger.info("All required tables exist.")
        return False
    except Exception:
        app.logger.exception("Error while ensuring tables exist")
        raise


@app.route("/admin/ensure_tables")
def admin_ensure_tables():
    try:
        created = ensure_tables_exist()
        if created:
            return "Created missing tables", 200
        return "All tables present", 200
    except Exception as e:
        return f"Error ensuring tables: {e}", 500


if hasattr(app, "before_first_request"):

    @app.before_first_request
    def _ensure_tables_before_first_request():
        try:
            ensure_tables_exist()
        except Exception:
            # If table creation fails, allow the app to continue so UI can still
            # serve read-only flows (e.g., Amadeus search cached in session).
            pass

else:
    # Some Flask distributions (or future versions) may not expose
    # `before_first_request`. In that case the startup block in
    # `if __name__ == '__main__'` will still call `ensure_tables_exist()`.
    pass


# ─── ROUTES ─────────────────────────────────────────────────────────────────────


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/flights")
def flights():
    return render_template("index.html")


@app.route("/flights/search")
def flight_search():
    origin = (request.args.get("origin", "") or "").upper()
    destination = (request.args.get("destination", "") or "").upper()
    dep_date = request.args.get("date", "")
    try:
        passengers = int(request.args.get("passengers", 1))
    except ValueError:
        passengers = 1
    cabin = (request.args.get("cabin", "ECONOMY") or "ECONOMY").upper()

    api_status = "Not connected"
    flights = []

    # Basic rate limiting per-IP
    client_ip = request.remote_addr or "unknown"
    if is_rate_limited(client_ip):
        api_status = "Rate limit exceeded"
        app.logger.warning("Rate limit exceeded for %s", client_ip)
        return (
            render_template(
                "flight_results.html",
                flights=[],
                origin=origin,
                destination=destination,
                dep_date=dep_date,
                passengers=passengers,
                api_status=api_status,
                cabin=cabin,
            ),
            429,
        )

    # Input validation: IATA codes and date
    iata_re = re.compile(r"^[A-Z]{3}$")
    if origin and destination and dep_date:
        if not iata_re.match(origin) or not iata_re.match(destination):
            api_status = "Invalid origin/destination IATA codes"
            app.logger.info("Invalid IATA codes: %s -> %s",
                            origin, destination)
        else:
            try:
                dep_dt = datetime.strptime(dep_date, "%Y-%m-%d").date()
                if dep_dt < datetime.utcnow().date():
                    api_status = "Departure date cannot be in the past"
                elif cabin not in ("ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"):
                    api_status = "Invalid cabin class"
                else:
                    client = AmadeusClient()
                    api_status = "Connected"

                    offers = client.search_flight_offers(
                        origin=origin,
                        destination=destination,
                        departure_date=dep_date,
                        adults=passengers,
                        cabin=cabin,
                        currency=os.getenv("AMADEUS_CURRENCY", "PHP"),
                        max_results=200,
                    )

                    # Map offers to UI flights
                    flights = map_offers_to_ui_fields(
                        offers, passengers=passengers)

                    # Store serialized flights in server-side cache (Redis preferred)
                    try:
                        payload_list = [
                            serialize_ui_flight(f) for f in flights]
                        cache_id = save_amadeus_cache(
                            payload_list, ttl_seconds=20 * 60)
                        if cache_id:
                            session["amadeus_cache_id"] = cache_id
                            session["amadeus_passengers"] = passengers
                        else:
                            # fallback to session cookie if cache failed
                            session["amadeus_flights"] = payload_list
                            session["amadeus_passengers"] = passengers
                    except Exception:
                        app.logger.exception(
                            "Failed to cache Amadeus results server-side")
                        session["amadeus_flights"] = [
                            serialize_ui_flight(f) for f in flights]
                        session["amadeus_passengers"] = passengers

            except ValueError:
                api_status = "Invalid date format; expected YYYY-MM-DD"

    if not flights:
        flights = []

    return render_template(
        "flight_results.html",
        flights=flights,
        origin=origin,
        destination=destination,
        dep_date=dep_date,
        passengers=passengers,
        api_status=api_status,
        cabin=cabin,
    )


@app.route("/flights/book/<int:flight_id>", methods=["GET", "POST"])
def flight_book(flight_id):
    passengers = int(
        request.args.get("passengers", session.get("amadeus_passengers", 1))
    )

    # Distinguish Amadeus in-memory results from DB-backed flights.
    # Amadeus UI flights use ids starting at 10000 (see map_offers_to_ui_fields).
    is_amadeus = False
    flight = None

    if flight_id >= 10000:
        # Directly use the session cache for Amadeus results and avoid
        # any DB queries which may fail if migrations haven't been run.
        cache_id = session.get("amadeus_cache_id")
        match = None
        if cache_id:
            try:
                payload = load_amadeus_cache(cache_id)
                if payload:
                    match = next(
                        (f for f in payload if f.get("id") == flight_id), None)
            except Exception:
                app.logger.exception(
                    "Failed to load Amadeus cache, falling back to session payload")

        if match is None:
            cached = session.get("amadeus_flights", [])
            match = next((f for f in cached if f["id"] == flight_id), None)

        if match is None:
            flash("Flight not found. Please search again.", "error")
            return redirect(url_for("flights"))

        flight = deserialize_ui_flight(match)
        is_amadeus = True
    else:
        # DB-backed flight: perform a lookup but handle DB errors gracefully.
        try:
            flight = db.session.get(Flight, flight_id)
        except Exception as e:
            try:
                db.session.rollback()
            except Exception:
                pass
            logging.exception(
                "DB lookup failed, falling back to server-side/session cache: %s", e)

            match = None
            cache_id = session.get("amadeus_cache_id")
            if cache_id:
                try:
                    payload = load_amadeus_cache(cache_id)
                    if payload:
                        match = next(
                            (f for f in payload if f.get("id") == flight_id), None)
                except Exception:
                    app.logger.exception(
                        "Failed to read Amadeus cache during DB lookup fallback")

            if match is None:
                cached = session.get("amadeus_flights", [])
                match = next((f for f in cached if f["id"] == flight_id), None)
            if match:
                flight = deserialize_ui_flight(match)
                is_amadeus = True
            else:
                flash("Flight not found. Please search again.", "error")
                return redirect(url_for("flights"))

    form = FlightBookingForm()

    if request.method == "POST":
        # Enforce CSRF + validators
        if not form.validate_on_submit():
            flash(
                "Invalid booking details. Please check the form and try again.", "error")
            return (
                render_template(
                    "flight_book.html",
                    flight=flight,
                    passengers=passengers,
                    form=form,
                ),
                400,
            )

        passengers = int(form.passengers.data or passengers)
        name = (form.name.data or "").strip()
        email = (form.email.data or "").strip().lower()
        phone = (form.phone.data or "").strip()

        if is_amadeus:
            # For Amadeus flights: persist or reuse a Flight row so booking FK works
            try:
                # Try to locate an existing identical flight to avoid duplicates
                existing = None
                try:
                    existing = (
                        db.session.query(Flight)
                        .filter_by(
                            flight_number=flight.flight_number,
                            origin=flight.origin,
                            destination=flight.destination,
                            departure_time=flight.departure_time,
                            arrival_time=flight.arrival_time,
                        )
                        .first()
                    )
                except Exception:
                    db.session.rollback()

                if existing:
                    db_flight = existing
                else:
                    db_flight = Flight(
                        flight_number=flight.flight_number,
                        airline=flight.airline,
                        origin=flight.origin,
                        destination=flight.destination,
                        origin_city=flight.origin_city,
                        destination_city=flight.destination_city,
                        departure_time=flight.departure_time,
                        arrival_time=flight.arrival_time,
                        price=flight.price,
                        seats_available=max(100, passengers),
                        flight_class=flight.flight_class or "Economy",
                    )
                    db.session.add(db_flight)
                    db.session.flush()  # get db_flight.id

                # Create booking with unique reference, retrying on collision
                attempts = 0
                max_attempts = 5
                while True:
                    attempts += 1
                    ref = gen_ref()
                    booking = Booking(
                        reference=ref,
                        booking_type="flight",
                        flight_id=db_flight.id,
                        hotel_id=None,
                        guest_name=name,
                        guest_email=email,
                        guest_phone=phone,
                        passengers=passengers,
                        total_price=flight.price * passengers,
                        status="confirmed",
                    )
                    try:
                        with db.session.begin():
                            db.session.add(booking)
                        break
                    except IntegrityError:
                        db.session.rollback()
                        app.logger.warning(
                            "Reference collision when creating booking, retrying")
                        if attempts >= max_attempts:
                            raise

                return redirect(url_for("booking_confirm", ref=ref))
            except IntegrityError:
                app.logger.exception(
                    "Booking failed due to reference conflict (Amadeus path)")
                flash("Unable to complete booking right now. Please try again.", "error")
                return (
                    render_template(
                        "flight_book.html",
                        flight=flight,
                        passengers=passengers,
                        form=form,
                    ),
                    500,
                )
            except SQLAlchemyError:
                db.session.rollback()
                app.logger.exception("Booking failed (Amadeus DB path)")
                flash("Unable to complete booking right now. Please try again.", "error")
                return (
                    render_template(
                        "flight_book.html",
                        flight=flight,
                        passengers=passengers,
                        form=form,
                    ),
                    500,
                )
        else:
            # DB flight path (original logic)
            try:
                with db.session.begin():
                    db.session.refresh(flight)
                    if flight.seats_available < passengers:
                        return render_template(
                            "flight_results.html",
                            flights=[flight],
                            origin=flight.origin,
                            destination=flight.destination,
                            dep_date=flight.departure_time.date().isoformat(),
                            passengers=passengers,
                        )

                    # Create booking with unique reference and update seats atomically
                    attempts = 0
                    max_attempts = 5
                    while True:
                        attempts += 1
                        ref = gen_ref()
                        booking = Booking(
                            reference=ref,
                            booking_type="flight",
                            flight_id=flight_id,
                            hotel_id=None,
                            guest_name=name,
                            guest_email=email,
                            guest_phone=phone,
                            passengers=passengers,
                            total_price=flight.price * passengers,
                            status="confirmed",
                        )
                        try:
                            db.session.add(booking)
                            flight.seats_available -= passengers
                            # commit happens at context exit
                            break
                        except IntegrityError:
                            db.session.rollback()
                            app.logger.warning(
                                "Reference collision when creating booking, retrying")
                            if attempts >= max_attempts:
                                raise

                return redirect(url_for("booking_confirm", ref=ref))
            except IntegrityError:
                app.logger.exception(
                    "Booking failed due to reference conflict (DB-backed path)")
                flash("Unable to complete booking right now. Please try again.", "error")
                return (
                    render_template(
                        "flight_book.html",
                        flight=flight,
                        passengers=passengers,
                        form=form,
                    ),
                    500,
                )
            except SQLAlchemyError:
                db.session.rollback()
                app.logger.exception("Booking failed (DB-backed path)")
                flash("Unable to complete booking right now. Please try again.", "error")
                return (
                    render_template(
                        "flight_book.html",
                        flight=flight,
                        passengers=passengers,
                        form=form,
                    ),
                    500,
                )

    return render_template(
        "flight_book.html",
        flight=flight,
        passengers=passengers,
        form=form,
    )


# ── HOTELS ───────────────────────────────────────────────────────────────────


@app.route("/hotels")
def hotels():
    return render_template("index.html")


@app.route("/hotels/search")
def hotel_search():
    city = request.args.get("city", "")
    check_in = request.args.get("check_in", "")
    check_out = request.args.get("check_out", "")
    guests = int(request.args.get("guests", 1))
    nights = 1
    ci = None
    co = None
    if check_in and check_out:
        try:
            ci = datetime.strptime(check_in, "%Y-%m-%d").date()
            co = datetime.strptime(check_out, "%Y-%m-%d").date()
            nights = max(1, (co - ci).days)
        except ValueError:
            pass

    # Prefer Amadeus hotel search when city looks like a 3-letter IATA code
    iata_re = re.compile(r"^[A-Z]{3}$")
    use_amadeus = False
    if city and (iata_re.match(city.upper()) or os.getenv("AMADEUS_HOTELS", "1") == "1"):
        use_amadeus = True

    results = []
    api_status = None
    if use_amadeus:
        try:
            client = AmadeusClient()
            offers = client.search_hotel_offers(
                city_code=city.upper(),
                check_in=check_in or None,
                check_out=check_out or None,
                guests=guests,
                currency=os.getenv("AMADEUS_CURRENCY", "PHP"),
                max_results=50,
            )
            results = map_hotels_to_ui_fields(offers, guests=guests)
            api_status = "Connected"
            # Cache results server-side like flights
            try:
                cache_id = save_amadeus_cache([{
                    "id": h.id,
                    "name": h.name,
                    "city": h.city,
                    "price_per_night": h.price_per_night,
                } for h in results], ttl_seconds=20 * 60)
                session["amadeus_cache_id"] = cache_id
            except Exception:
                app.logger.exception("Failed to cache hotel offers")
        except AmadeusClientError as e:
            api_status = f"Amadeus error: {str(e)[:120]}"
        except Exception:
            api_status = "Amadeus unknown error"

    if not results:
        # Fallback to DB search
        query = Hotel.query
        if city:
            query = query.filter(Hotel.city.ilike(f"%{city}%"))
        results = query.all()

    return render_template(
        "hotel_results.html",
        hotels=results,
        city=city,
        check_in=check_in,
        check_out=check_out,
        guests=guests,
        nights=nights,
        api_status=api_status,
    )


@app.route("/hotels/book/<int:hotel_id>", methods=["GET", "POST"])
def hotel_book(hotel_id):
    hotel = db.session.get(Hotel, hotel_id)
    if hotel is None:
        abort(404)
    check_in = request.args.get("check_in", "")
    check_out = request.args.get("check_out", "")
    guests = int(request.args.get("guests", 1))

    nights = 1
    if check_in and check_out:
        try:
            ci = datetime.strptime(check_in, "%Y-%m-%d")
            co = datetime.strptime(check_out, "%Y-%m-%d")
            nights = max(1, (co - ci).days)
        except Exception:
            pass

    form = HotelBookingForm()

    if request.method == "POST":
        if not form.validate_on_submit():
            flash(
                "Invalid booking details. Please check the form and try again.",
                "error",
            )
            return (
                render_template(
                    "hotel_book.html",
                    hotel=hotel,
                    check_in=check_in,
                    check_out=check_out,
                    guests=guests,
                    nights=nights,
                    form=form,
                ),
                400,
            )

        guests_int = int(form.guests.data)
        guest_name = form.name.data.strip()
        guest_email = form.email.data.strip().lower()
        guest_phone = (form.phone.data or "").strip()
        ci = form.check_in.data
        co = form.check_out.data
        nights_actual = nights
        if ci and co:
            nights_actual = max(1, (co - ci).days)

        try:
            with db.session.begin():
                db.session.refresh(hotel)
                if hotel.rooms_available < max(1, guests_int):
                    return render_template(
                        "hotel_results.html",
                        hotels=[hotel],
                        city=hotel.city,
                        check_in=check_in,
                        check_out=check_out,
                        guests=guests_int,
                        nights=nights,
                    )

                # create booking and handle possible reference collision
                attempts = 0
                max_attempts = 5
                while True:
                    attempts += 1
                    ref = gen_ref()
                    booking = Booking(
                        reference=ref,
                        booking_type="hotel",
                        flight_id=None,
                        hotel_id=hotel_id,
                        guest_name=guest_name,
                        guest_email=guest_email,
                        guest_phone=guest_phone,
                        passengers=guests_int,
                        check_in=ci,
                        check_out=co,
                        total_price=hotel.price_per_night * nights_actual,
                        status="confirmed",
                    )
                    try:
                        db.session.add(booking)
                        hotel.rooms_available -= max(1, guests_int)
                        break
                    except IntegrityError:
                        db.session.rollback()
                        app.logger.warning(
                            "Reference collision when creating hotel booking, retrying")
                        if attempts >= max_attempts:
                            raise

            return redirect(url_for("booking_confirm", ref=ref))
        except IntegrityError:
            db.session.rollback()
            app.logger.exception(
                "Booking failed due to reference conflict (hotel path)")
            flash("Unable to complete booking right now. Please try again.", "error")
            return (
                render_template(
                    "hotel_book.html",
                    hotel=hotel,
                    check_in=check_in,
                    check_out=check_out,
                    guests=guests,
                    nights=nights,
                    form=form,
                ),
                500,
            )
        except SQLAlchemyError:
            db.session.rollback()
            app.logger.exception("Booking failed (hotel path)")
            flash("Unable to complete booking right now. Please try again.", "error")
            return (
                render_template(
                    "hotel_book.html",
                    hotel=hotel,
                    check_in=check_in,
                    check_out=check_out,
                    guests=guests,
                    nights=nights,
                    form=form,
                ),
                500,
            )

    return render_template(
        "hotel_book.html",
        hotel=hotel,
        check_in=check_in,
        check_out=check_out,
        guests=guests,
        nights=nights,
        form=form,
    )


# ── BOOKING ──────────────────────────────────────────────────────────────────


@app.route("/booking/confirm/<ref>")
def booking_confirm(ref):
    booking = Booking.query.filter_by(reference=ref).first_or_404()
    item = booking.flight if booking.booking_type == "flight" else booking.hotel
    return render_template("booking_confirm.html", booking=booking, item=item)


@app.route("/booking/lookup", methods=["GET", "POST"])
def booking_lookup():
    booking = None
    item = None
    if request.method == "POST":
        ref = request.form.get("reference", "").upper()
        booking = Booking.query.filter_by(reference=ref).first()
        if booking:
            item = booking.flight if booking.booking_type == "flight" else booking.hotel
    return render_template("booking_lookup.html", booking=booking, item=item)


# --- Simple file-backed user store and auth routes ------------------------
USERS_FILE = os.path.join(os.path.dirname(__file__), "users.json")


def load_users():
    try:
        if os.path.exists(USERS_FILE):
            with open(USERS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception:
        app.logger.exception("Failed to load users.json")
    return {}


def save_users(data):
    try:
        with open(USERS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f)
        return True
    except Exception:
        app.logger.exception("Failed to save users.json")
        return False


@app.route("/signin")
def signin():
    return redirect(url_for('login'))


@app.route("/login")
def login():
    return render_template("login.html")


@app.route("/signup")
def signup():
    return render_template("signup.html")


@app.route("/auth/signup", methods=["POST"])
def auth_signup():
    name = (request.form.get("name", "") or "").strip()
    email = (request.form.get("email", "") or "").strip().lower()
    password = request.form.get("password", "") or ""
    password2 = request.form.get("password2", "") or ""
    if not email or not password:
        flash("Please provide email and password", "error")
        return redirect(url_for("signup"))
    if password != password2:
        flash("Passwords do not match", "error")
        return redirect(url_for("signup"))
    users = load_users()
    if email in users:
        flash("Account with that email already exists", "error")
        return redirect(url_for("signup"))
    users[email] = {"name": name,
                    "password_hash": generate_password_hash(password)}
    save_users(users)
    session["user"] = {"email": email, "name": name}
    flash("Account created. You are now signed in.", "success")
    return redirect(url_for("index"))


@app.route("/auth/login", methods=["POST"])
def auth_login():
    email = (request.form.get("email", "") or "").strip().lower()
    password = request.form.get("password", "") or ""
    users = load_users()
    user = users.get(email)
    if not user or not check_password_hash(user.get("password_hash", ""), password):
        flash("Invalid credentials", "error")
        return redirect(url_for("login"))
    session["user"] = {"email": email, "name": user.get("name")}
    flash("Signed in successfully", "success")
    return redirect(url_for("index"))


@app.route("/logout")
def logout():
    session.pop("user", None)
    flash("Signed out", "success")
    return redirect(url_for("index"))


if __name__ == "__main__":
    # Dev-only entrypoint. In production, use Gunicorn (or your platform's WSGI server).
    # Kept for local usage (python app.py).
    from os import getenv

    host = "0.0.0.0"
    port = int(getenv("PORT", "5000"))

    with app.app_context():
        try:
            ensure_tables_exist()
        except Exception:
            app.logger.exception("ensure_tables_exist() failed at startup")

    # Running Flask dev server locally is fine; for production, use Gunicorn.
    app.run(host=host, port=port, debug=False)
