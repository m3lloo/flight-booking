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
)
from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate
from datetime import datetime
import os
import random
import string

from dotenv import load_dotenv
from urllib.parse import urlparse

# --- Inlined amadeus.py ---
import time
import requests
import logging


class AmadeusClientError(Exception):
    pass


class AmadeusClient:
    """Minimal Amadeus API client for Flight Offers Search."""

    def __init__(self):
        # Use environment variables or replace these with your actual keys for testing
        self.api_key = os.getenv("AMADEUS_API_KEY", "YOUR_API_KEY")
        self.api_secret = os.getenv("AMADEUS_API_SECRET", "YOUR_API_SECRET")

        self.token_url = (
            "https://test.api.amadeus.com/v1/security/oauth2/token"
        )
        self.flight_offers_search_url = (
            "https://test.api.amadeus.com/v2/shopping/flight-offers"
        )

        if not self.api_key or not self.api_secret:
            raise AmadeusClientError(
                "Missing AMADEUS_API_KEY / AMADEUS_API_SECRET"
            )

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
            "Amadeus: access token obtained, expires_in=%s", expires_in
        )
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
                {"id": str(i + 1), "travelerType": "ADULT"}
                for i in range(adults)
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
                iata = first["itineraries"][0]["segments"][0]["departure"][
                    "iataCode"
                ]
            except Exception:
                pass
                logging.info(
                    "Amadeus: first offer price.total=%s", price_total
                )
                logging.info("Amadeus: dep.iataCode=%s", iata)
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
                offer["travelerPricings"][0]["fareDetailsBySegment"][0][
                    "cabin"
                ]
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
            print(f"Skipping offer {i} due to parsing error: {e}")
            continue

    return mapped


# --- Inlined app_forms.py ---


class BaseBookingForm(FlaskForm):
    name = StringField(
        "name", validators=[DataRequired(), Length(min=2, max=200)]
    )
    email = StringField(
        "email", validators=[DataRequired(), Email(), Length(max=200)]
    )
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
    "FLASK_SECRET_KEY", "dev-secret-key-change-in-production"
)

app.config["WTF_CSRF_ENABLED"] = True

# Expect a DATABASE_URL for Supabase/PostgreSQL. Fail early if missing.
db_url = os.getenv("DATABASE_URL")
if not db_url:
    raise RuntimeError(
        "DATABASE_URL is required for Supabase/PostgreSQL. "
        "Set it in your environment (or on your platform as a secret). "
        "Example: postgres://user:password@db.<project>.supabase.co:"
        "/5432/postgres"
    )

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
                "Missing tables detected: %s. Creating tables...", missing
            )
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
    origin = request.args.get("origin", "").upper()
    destination = request.args.get("destination", "").upper()
    dep_date = request.args.get("date", "")
    passengers = int(request.args.get("passengers", 1))
    cabin = (request.args.get("cabin", "ECONOMY") or "ECONOMY").upper()

    api_status = "Not connected"
    flights = []

    if origin and destination and dep_date:
        try:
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

            # Use the local mapper defined above (inlined Amadeus helper)
            flights = map_offers_to_ui_fields(offers, passengers=passengers)

            # ── Cache flights in session so flight_book can retrieve them ──
            session["amadeus_flights"] = [
                serialize_ui_flight(f) for f in flights
            ]
            session["amadeus_passengers"] = passengers

        except AmadeusClientError as e:
            api_status = f"Amadeus error: {str(e)[:120]}"
        except Exception as e:
            api_status = f"Amadeus unknown error: {str(e)[:120]}"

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
                "DB lookup failed, falling back to session cache: %s", e
            )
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
        passengers = int(request.form.get("passengers", passengers))
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        phone = request.form.get("phone", "").strip()

        if not name or not email:
            flash("Please fill in all required fields.", "error")
            return (
                render_template(
                    "flight_book.html",
                    flight=flight,
                    passengers=passengers,
                    form=form,
                ),
                400,
            )

        if is_amadeus:
            # For Amadeus flights: persist a Flight row so booking FK works
            try:
                with db.session.begin():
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

                    ref = gen_ref()
                    while (
                        Booking.query.filter_by(reference=ref).first()
                        is not None
                    ):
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
                    db.session.add(booking)

                return redirect(url_for("booking_confirm", ref=ref))
            except Exception:
                flash(
                    "Unable to complete booking right now. Please try again.",
                    "error",
                )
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

                    ref = gen_ref()
                    while (
                        Booking.query.filter_by(reference=ref).first()
                        is not None
                    ):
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
                    flight.seats_available -= passengers
                    db.session.add(booking)

                return redirect(url_for("booking_confirm", ref=ref))
            except Exception:
                flash(
                    "Unable to complete booking right now. Please try again.",
                    "error",
                )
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

    query = Hotel.query
    if city:
        query = query.filter(Hotel.city.ilike(f"%{city}%"))

    nights = 1
    if check_in and check_out:
        try:
            ci = datetime.strptime(check_in, "%Y-%m-%d").date()
            co = datetime.strptime(check_out, "%Y-%m-%d").date()
            nights = max(1, (co - ci).days)
        except ValueError:
            pass

    results = query.all()

    return render_template(
        "hotel_results.html",
        hotels=results,
        city=city,
        check_in=check_in,
        check_out=check_out,
        guests=guests,
        nights=nights,
    )


@app.route("/hotels/book/<int:hotel_id>", methods=["GET", "POST"])
def hotel_book(hotel_id):
    hotel = Hotel.query.get_or_404(hotel_id)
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

                ref = gen_ref()
                while (
                    Booking.query.filter_by(reference=ref).first() is not None
                ):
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
                hotel.rooms_available -= max(1, guests_int)
                db.session.add(booking)

            return redirect(url_for("booking_confirm", ref=ref))
        except Exception:
            flash(
                "Unable to complete booking right now. Please try again.",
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
    item = (
        booking.flight if booking.booking_type == "flight" else booking.hotel
    )
    return render_template("booking_confirm.html", booking=booking, item=item)


@app.route("/booking/lookup", methods=["GET", "POST"])
def booking_lookup():
    booking = None
    item = None
    if request.method == "POST":
        ref = request.form.get("reference", "").upper()
        booking = Booking.query.filter_by(reference=ref).first()
        if booking:
            item = (
                booking.flight
                if booking.booking_type == "flight"
                else booking.hotel
            )
    return render_template("booking_lookup.html", booking=booking, item=item)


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
