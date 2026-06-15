Flight Booking System
=====================

Minimal Flask-based flight & hotel booking demo.

Getting started
---------------

- Create and activate a virtual environment (recommended):

```bash
python -m venv .venv
source .venv/Scripts/activate   # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

- Copy `.env.example` -> `.env` and fill in secrets (do NOT commit `.env`).
 - Copy `.env.example` -> `.env` and fill in secrets (do NOT commit `.env`).

- Run locally:

```bash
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

Git and deployment notes
------------------------

- `.gitignore` already ignores `.env` and `.venv`. Do not commit secrets.
- If you use migrations, add the `migrations/` directory to the repo when ready.

Troubleshooting
---------------

- If you see database errors about missing tables, use the admin endpoint above or ensure `DATABASE_URL` is correct.
- If Amadeus searches fail, check `AMADEUS_API_KEY` and `AMADEUS_API_SECRET` in `.env`.

License
-------

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

Notes about this repository
---------------------------

- `Procfile` has been removed (not required for Vercel). If you deploy to a platform that uses a Procfile (like Heroku), add one back or use the platform's recommended startup configuration.
- Test and tooling files have been removed from the production tree (for a minimal production bundle). CI still runs `flake8` and will run tests if they exist in the repo.
- The repository ignores local secret files: add values to `.env` locally and do not commit them. 

To enable CI/CD on GitHub (lint + optional tests), ensure your repository has the workflows in `.github/workflows/` and configure any required secrets for deployments in your chosen platform.
# SkyWay
