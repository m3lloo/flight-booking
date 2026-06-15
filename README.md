Flight Booking System
=====================

A small, friendly Flask app for searching and booking flights and hotels.

Quick start (Windows PowerShell)
--------------------------------

1. Create a virtual environment and activate it:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

2. Install runtime dependencies:

```powershell
pip install -r requirements.txt
```

3. Copy the example env and add your keys (do NOT commit `.env`):

```powershell
copy .env.example .env
# Edit .env and set DATABASE_URL, FLASK_SECRET_KEY, AMADEUS_API_KEY, AMADEUS_API_SECRET
```

4. Run the app:

```powershell
python app.py
```

5. (Optional) Create any missing database tables from the browser:

Visit http://localhost:5000/admin/ensure_tables

How to develop
--------------

- For linting/formatting/testing, install developer tools:

```powershell
pip install -r dev-requirements.txt
```

- Run `flake8` and `black` before opening PRs.

Notes
-----

- `.gitignore` already ignores `.env` and `.venv`. Do not commit secrets.
- If you use migrations, add the `migrations/` directory to the repo when ready.
- If you deploy to a platform that requires a `Procfile`, add one with your startup command.

Troubleshooting
---------------

- If you see database errors about missing tables, use the admin endpoint above or ensure `DATABASE_URL` is correct.
- If Amadeus searches fail, check `AMADEUS_API_KEY` and `AMADEUS_API_SECRET` in `.env`.

License
-------

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

