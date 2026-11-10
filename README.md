# Pasaje

Search and book flights and hotels across Asia. A Flask JSON API (Python) with a React + TypeScript front end.

```
backend/            Flask API
  app/api/          flights, hotels, bookings, auth blueprints
  app/services/     Amadeus client, booking transactions, cache, rate limit
  app/models.py     SQLAlchemy models
  tests/            pytest
frontend/           Vite + React + TypeScript
  src/pages/        one file per route
  src/components/   Layout, SearchPanel, Air (WebGL background), ui
  src/styles/       Hallmark "Atelier" tokens, base, components, pages
  public/photos/    Creative Commons photographs (credited in the footer)
api/index.py        Vercel serverless entrypoint
supabase_schema.txt  SQL to create the tables in Supabase
```

## Run it locally

```powershell
python -m venv .venv; .venv\Scripts\Activate.ps1
pip install -r dev-requirements.txt
copy .env.example .env            # add keys if you have them
python -m flask --app backend.wsgi seed-demo   # sample flights and hotels (SQLite only)
python -m flask --app backend.wsgi run --port 5000

cd frontend; npm install; npm run dev   # http://localhost:5173, proxies /api to :5000
```

Without Amadeus keys the API serves the sample schedules from the database and says so in the UI.

## Database

`POSTGRES_URL` (or `DATABASE_URL`) selects PostgreSQL. Create the tables by running `supabase_schema.txt`
in the Supabase SQL editor, or from the command line with `python -m flask --app backend.wsgi reset-db`
(this drops existing tables). Tables are created automatically only on SQLite. `seed-demo` refuses to
touch non-SQLite databases unless you pass `--force`.

## Deploy (Vercel)

`vercel.json` builds `frontend/` and serves the Flask app from `api/index.py`. Set `FLASK_SECRET_KEY`,
`POSTGRES_URL`, `AMADEUS_API_KEY` and `AMADEUS_API_SECRET`. The Flask app also serves `frontend/dist`
after `npm run build`, for one-server hosting.

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/flights/search` | `origin, destination, date, passengers, cabin` |
| POST | `/api/flights/book` | `searchId, offerId, passengers, name, email, phone` |
| GET | `/api/hotels/search` | `city, checkIn, checkOut, guests` |
| POST | `/api/hotels/book` | `searchId, offerId, guests, checkIn, checkOut, name, email, phone` |
| GET | `/api/bookings/<ref>` | only in the browser that booked |
| POST | `/api/bookings/lookup` | `reference, email` |
| GET/POST | `/api/auth/me, signup, login, logout` | cookie session |

Writes require the header `X-Requested-With: pasaje` (CSRF guard). Totals are always recomputed on the server.

## Tests

`pytest` for the API, `npm run build` in `frontend/` to type-check the UI. MIT licensed.
