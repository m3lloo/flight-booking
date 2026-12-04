# Pasaje

Search and book flights, stays, cars and tours across Asia. A Flask JSON API (Python) with a React + TypeScript front end.

**What you can do**

- Flights (one-way and round trip), stays, cars, and things to do, with filters and sorting on every results page.
- Book a flight and a stay together for 5% off. Cars and tours are booked on their own.
- Per-traveller details, a seat map with paid extra-legroom seats, and extras: meals, extra bags, priority boarding, lounge, travel insurance, airport transfers, hotel breakfast and late checkout, car add-ons, tour upgrades.
- Room types and several rooms per stay, with stock counted per night.
- Promo codes, loyalty points (Member, Silver, Gold), sandbox payments (test cards, GCash, Maya, or hold now and pay later).
- Cancel with a published refund policy, change contact and passenger details, online check-in with boarding passes, e-ticket PDF and confirmation email, hotel reviews after check-out.
- Saved searches and price alerts, trips that follow your account, a display-currency switcher.
- An admin dashboard: revenue, bookings, and editing of flights, hotels, cars, tours, add-ons, promo codes, reviews and users.

```
backend/            Flask API
  app/api/          blueprints: flights, hotels, cars, tours, checkout, bookings, account, auth, admin, cron
  app/services/     pricing, checkout, inventory, seats, payments, loyalty, check-in, documents (PDF), mailer, alerts, search
  app/catalogue.py  add-ons, promo codes, cars, tours, room types and the business rules
  app/models.py     SQLAlchemy models
  tests/            pytest
frontend/           Vite + React + TypeScript
  src/pages/        one file per route
  src/components/   Layout, SearchPanel, checkout/, booking/, account/, admin/, shared pieces
wsgi.py             `py wsgi.py`: builds the frontend and serves it with the API
api/index.py        Vercel serverless entrypoint
supabase_schema.txt SQL for Supabase: creates or upgrades every table. Safe to run again.
```

## Run it locally

```powershell
python -m venv .venv; .venv\Scripts\Activate.ps1
pip install -r dev-requirements.txt
copy .env.example .env            # optional settings
py wsgi.py                        # http://localhost:5000: API and frontend together
```

`py wsgi.py` installs `frontend/node_modules` and builds the frontend on first run (and whenever its sources change), so `npm run dev` is not needed. Needs Node.js. On SQLite, load sample flights and stays once with `python -m flask --app backend.wsgi seed-demo`.

Flights and stays always come from the sample schedules in the database.
To try the admin area: sign up, then `python -m flask --app backend.wsgi make-admin you@example.com`.

## Database

`POSTGRES_URL` (or `DATABASE_URL`) selects PostgreSQL. Tables are created automatically only on SQLite.

**Supabase: paste `supabase_schema.txt` into the SQL editor and run it.** It does the right thing in every case:

| Your database | What running it does |
| --- | --- |
| Empty | Creates everything and loads the starter catalogue. |
| Already holds Pasaje data | Keeps every row, adds the new columns and tables, marks existing bookings as paid, loads the catalogue. |
| Already upgraded | Changes nothing. Add-on prices or promo codes you edited stay edited. |

It runs as one transaction, so a failure leaves the database untouched. Run it **before** deploying a release that needs it: `GET /api/health` reports `"status": "needs_migration"` when the database is behind.
The schema file is generated from the same catalogue the app uses; `pytest` fails if the two drift (`flask export-seed-sql` regenerates the seed block).

Other commands: `flask init-db`, `flask reset-db` (drops tables), `flask seed-catalogue`, `flask make-admin EMAIL`, `flask check-alerts`, `flask expire-pending`.

## Settings

See `.env.example` for all of them. The ones that matter:

| Variable | Purpose |
| --- | --- |
| `FLASK_SECRET_KEY`, `POSTGRES_URL` | Required in production. |
| `PAYMENT_MODE` | `sandbox` (the only mode). Accepts published test cards, stores only brand and last four digits, refuses real cards. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `PUBLIC_URL` | Outgoing email. Optional: this is a sample project, so email is off. Without `SMTP_HOST`, mail is logged and recorded as skipped in `email_log`, and the UI says email is disabled. |
| `ADMIN_EMAILS` | Comma-separated emails that are administrators. |
| `CRON_SECRET` | Protects `/api/cron/maintenance`. |

**Payments are a sandbox.** Test cards: `4242 4242 4242 4242` approves, `4000 0000 0000 0002` declines, `4000 0000 0000 9995` has insufficient funds. Going live means adding a provider (PayMongo, Stripe) behind `services/payments.py` (`validate`, `charge`, `refund`).

**Scheduled job.** `POST /api/cron/maintenance` (header `Authorization: Bearer <CRON_SECRET>`) releases unpaid holds and checks price alerts. `.github/workflows/maintenance.yml` calls it every 6 hours once the `SITE_URL` and `CRON_SECRET` repository secrets exist; any scheduler can do the same. Expired holds are also released whenever someone books or opens a booking, so the job is a safety net.

## Deploy (Vercel)

`vercel.json` builds `frontend/` and serves the Flask app from `api/index.py`. Set `FLASK_SECRET_KEY`, `POSTGRES_URL`, and optionally the SMTP, `ADMIN_EMAILS` and `CRON_SECRET` variables. The Flask app also serves `frontend/dist` after `npm run build`, for one-server hosting.

## Tests

```powershell
python -m pytest -q                       # SQLite
$env:TEST_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/postgres"
python -m pytest -q                       # a throwaway PostgreSQL; the schema is built by running supabase_schema.txt
```

CI runs both, plus the front end build. The PostgreSQL run drops and recreates the `public` schema, so only point it at a scratch database.

## API

Writes require the header `X-Requested-With: pasaje` (CSRF guard). Prices are always computed on the server from its own offers and catalogue; the client sends offer ids, extra codes and seat codes, never amounts.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/flights/search` | `origin, destination, date, passengers, cabin, returnDate?` (adds `returnOffers`) |
| GET | `/api/flights/seatmap` | `searchId, offerId` |
| GET | `/api/hotels/search` | `city, checkIn, checkOut, guests, rooms` |
| GET | `/api/hotels/<id>/reviews` | |
| GET | `/api/cars/search` | `city, pickupDate, dropoffDate` |
| GET | `/api/tours/search` | `city, date, participants` |
| POST | `/api/checkout/quote` | A priced breakdown for a cart: `flight`, `hotel`, `car` or `tour`, `extras`, `promoCode`, `redeemPoints` |
| POST | `/api/checkout` | The cart plus `name, email, phone, payment` |
| POST | `/api/flights/book`, `/api/hotels/book`, `/api/cars/book`, `/api/tours/book` | One-product shortcuts for the same checkout |
| GET | `/api/addons`, `/api/meta` | Catalogue, room types, rules, test cards |
| POST | `/api/promos/validate` | |
| GET | `/api/bookings/<ref>` | The browser or account that booked it |
| POST | `/api/bookings/lookup` | `reference, email` |
| POST | `/api/bookings/<ref>/cancel-quote`, `/cancel`, `/pay`, `/checkin`, `/ticket`, `/boarding-pass`, `/resend`, `/review` | Owner, or send `email` in the body |
| PATCH | `/api/bookings/<ref>` | Phone, traveller names and passports |
| GET/POST | `/api/auth/me, signup, login, logout`, PATCH `/api/auth/profile` | Cookie session |
| GET/POST/DELETE | `/api/account/trips, claim, loyalty, searches, alerts` | Signed in |
| GET/POST/PUT/DELETE | `/api/admin/...` | Administrators only |
| POST | `/api/cron/maintenance` | `CRON_SECRET` |
