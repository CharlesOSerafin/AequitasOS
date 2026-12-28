# AequitasOS

AequitasOS is a full-stack training log and analytics app for endurance and strength athletes. You log workouts, see your volume and training load over time, and set goals that fill in automatically from the workouts you log.

It's also my portfolio project. I'm a college athlete and computer science student focused on software security, and I built it to be something I'd actually use for training and an example of how I build software.

---

## Features

**Workouts**
- Log rowing, running, biking, lifting, and recovery sessions with duration, distance, RPE (1 to 10), and notes
- Edit and delete past workouts
- Workout history, newest first

**Dashboard**
- Totals for workouts, distance, training time, average RPE, and training load (duration × RPE)
- Recent training load compared with your longer-term average
- Charts for training load, distance volume, and the workout type breakdown

The load and recovery numbers are simple app metrics. They aren't validated sports-science or medical assessments.

**Goals**
- Distance, time, training load, and strength goals with a progress bar
- Distance, time, and load goals can track themselves. Progress is the sum of your workouts from the goal's start onward, optionally only one type (for example, only rowing).
- Strength and other manual goals take a value you update yourself
- Edit or delete any goal

**Security**
- Argon2 password hashing
- JWT auth through the OAuth2 password flow
- Every workout and goal query is scoped to the logged-in user, and tests check it
- Secrets come from the environment. The API refuses to start without a strong `SECRET_KEY`.
- CORS restricted to configured frontend origins
- Input validation on every write endpoint
- Rate limits on login (per IP and per account) and on registration
- Content Security Policy and other security headers on every page

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, Recharts |
| Backend | Python, FastAPI, SQLAlchemy, Pydantic, Alembic, Uvicorn |
| Database | PostgreSQL 16 (Docker Compose for local development) |
| Auth | JWT (python-jose), Argon2 (passlib) |
| Testing and CI | pytest, GitHub Actions |

---

## Getting started

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), Python 3.10 or newer, Node.js 20 or newer, and Git.

### 1. Clone

```bash
git clone https://github.com/CharlesOSerafin/AequitasOS.git
cd AequitasOS
```

### 2. Start the database

```bash
docker compose up -d
```

This runs Postgres 16 on `localhost:5432` with the user, password, and database all set to `aequitas`/`strongpassword`/`aequitas`. To change them, copy `.env.example` to `.env` in the repo root and edit it before the first start.

### 3. Set up the backend

```bash
cd backend
python -m venv venv
```

Activate the virtual environment:

| macOS / Linux | Windows (PowerShell) |
| --- | --- |
| `source venv/bin/activate` | `venv\Scripts\Activate.ps1` |

Then install the dependencies and create your config file:

```bash
pip install -r requirements-dev.txt
cp .env.example .env          # Windows: copy .env.example .env
```

Generate a secret key and paste it into `backend/.env` as `SECRET_KEY=...`:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Create the database tables, then start the API:

```bash
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

- API: http://localhost:8000
- Interactive docs: http://localhost:8000/docs
- Health check: http://localhost:8000/health

### 4. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev -- --port 3001
```

Open http://localhost:3001, register an account, and log in.

The frontend calls `http://localhost:8000` by default. To point it at another backend, copy `frontend/.env.example` to `frontend/.env.local` and set `NEXT_PUBLIC_API_BASE_URL`.

### Makefile shortcuts (macOS / Linux)

```bash
make db-up        # start Postgres
make migrate      # apply migrations
make backend      # run the API
make frontend     # run the frontend
make test         # run the backend tests
```

---

## On your iPhone

A small iPhone app in `ios/` opens AequitasOS from your Mac over your home Wi-Fi. Nothing is hosted publicly. You need Xcode with your Apple ID added, and an iPhone with Developer Mode on.

1. Start the database and `make backend`.
2. In a second terminal, run `make phone`. It builds the frontend and serves it on port 3002. Leave it running while you use the app.
3. Connect the iPhone and run `make phone-install`. The first time, trust the developer profile on the phone under **Settings > General > VPN & Device Management**, and allow Local Network access when the app asks.

After a frontend change, restart `make phone`. The app only needs reinstalling when `ios/` changes, or every 7 days with a free Apple ID.

The connection is plain HTTP, so anyone on the same Wi-Fi can open the login page and could read the traffic. Use it at home, not on shared networks. The API and database still only listen on the Mac itself.

---

## Running the tests

```bash
cd backend
python -m pytest
```

The tests use a temporary SQLite database, so they need no setup. To run them against Postgres, point `TEST_DATABASE_URL` at a **separate, empty** database, because the tests delete every row between cases:

```bash
TEST_DATABASE_URL=postgresql://aequitas:strongpassword@localhost:5432/aequitas_test python -m pytest
```

On every push and pull request, GitHub Actions applies all migrations to a fresh Postgres database and runs the tests there. It also type checks, lints, and builds the frontend.

---

## Configuration

Backend settings live in `backend/.env` (see `backend/.env.example`):

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SECRET_KEY` | yes | none | Signs login tokens. At least 32 characters. |
| `DATABASE_URL` | no | local Docker database | Postgres connection string |
| `ALGORITHM` | no | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | `60` | How long a login lasts |
| `CORS_ORIGINS` | no | `http://localhost:3001,http://127.0.0.1:3001` | Frontend origins allowed to call the API |
| `ENABLE_API_DOCS` | no | `true` | Set `false` in production to hide `/docs` |
| `RATE_LIMIT_ENABLED` | no | `true` | Login and registration limits. Leave on. |

Never commit a `.env` file. Only the `.env.example` files belong in Git.

---

## API

All routes except register, login, `/`, and `/health` need an `Authorization: Bearer <token>` header.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/auth/register` | Create an account (JSON: `email`, `password`, optional `first_name`, `last_name`) |
| POST | `/auth/login` | Log in (form fields `username` = email, `password`). Returns `access_token`. |
| GET | `/me` | Current user |
| GET | `/workouts/` | List your workouts |
| POST | `/workouts/` | Log a workout |
| PUT | `/workouts/{id}` | Replace a workout |
| DELETE | `/workouts/{id}` | Delete a workout |
| GET | `/goals/` | List your goals with current progress |
| POST | `/goals/` | Create a goal (`tracking`: `manual` or `auto`) |
| PATCH | `/goals/{id}` | Edit a goal's title, target, progress, or unit |
| DELETE | `/goals/{id}` | Delete a goal |
| GET | `/health` | API and database status |

Full request and response schemas are at `/docs` while the backend is running.

---

## Deploying

See [DEPLOY.md](DEPLOY.md) for putting the app online with Vercel, Render, and Neon.

---

## Project structure

```text
AequitasOS/
├── backend/
│   ├── alembic/              database migrations
│   ├── app/
│   │   ├── api/              route handlers (auth, workouts, goals)
│   │   ├── core/config.py    settings from the environment
│   │   ├── db/session.py     database engine and sessions
│   │   ├── models/           SQLAlchemy tables
│   │   ├── schemas/          Pydantic request and response models
│   │   ├── security/         JWT, password hashing, current-user dependency
│   │   └── main.py           FastAPI app, CORS, routers
│   ├── tests/                pytest suite
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── app/                  pages: home, login, register, dashboard, workouts, goals
│   ├── lib/api.ts            API client
│   └── package.json
├── .github/workflows/ci.yml
├── docker-compose.yml
└── Makefile
```

---

## Troubleshooting

**`RuntimeError: SECRET_KEY is not set`.** Create `backend/.env` from `backend/.env.example` and add a key (see step 3).

**`connection refused` on port 5432.** The database isn't running. Start Docker Desktop, then run `docker compose up -d` from the repo root. `docker ps` should list `aequitas-db`.

**`Could not import module "app.main"`.** Uvicorn was started from the wrong folder. Run it from `backend/`.

**`alembic: command not found`.** Run it through Python with the venv active: `python -m alembic upgrade head`.

**A database error about missing columns** (for example `goals.tracking`). Your database is behind the code. Run `python -m alembic upgrade head`. Check where you are with `python -m alembic current`.

**Hydration warning in the browser console mentioning `data-gr-ext-installed`.** A browser extension (Grammarly) changed the page before React loaded. It's harmless. Disable the extension or use a private window to confirm.

**The frontend can't reach the API.** Check that the backend is running on port 8000 and that the frontend's origin is in `CORS_ORIGINS`.

---

## Roadmap

- Strava, Garmin, and Concept2 imports
- Weekly summaries, PR detection, and better recovery analytics

---

## License

All rights reserved for now. The project is under active personal development.
