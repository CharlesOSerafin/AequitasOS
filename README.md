# Argo

**Athletic Training, Performance and Recovery**

Argo is a training app for endurance and strength athletes. It suggests a workout for today and plans the week around your practices. You log what you did, see your training load over time, and set goals that fill in from your workouts.

I'm a D1 athlete, and I started Argo because I wanted a better way to handle my training and recovery over breaks. It's a personal project I build for fun, and it isn't affiliated with or endorsed by my school or athletic program.

The app used to be called AequitasOS. The repository, the database and the Xcode project still use that name.

---

## Features

**Workouts**
- Log rowing, running, biking, lifting, and recovery sessions with duration, distance, RPE (1 to 10), and notes
- Rowing, running and biking need a distance. One that syncs or imports without it is kept and marked, so you can add it.
- On a lifting workout, log exercises with sets, reps and weight. A new set copies the one before it, and each exercise shows what you did last time.
- A workout you haven't saved yet stays on your device if the page reloads or a save fails. Logging out clears it.
- If the server can't be reached, the app shows what it loaded last, says how old that is and keeps trying. That copy stays on the device until you log out.
- Edit past workouts, or delete them with a few seconds to undo
- Asks before saving something that looks like a typo, such as 9.5 meters in 41 minutes, or the same workout twice
- Search the history by distance, exercise, month or notes, and filter it by type
- Recent workouts first, with the full history one tap away

**Today**
- The week at a glance, with a dot for every session that's filled in once it's done
- One suggested workout with its distance or time, target pace and heart rate, and the reason for it. Log it with the numbers filled in, or change its day or sport.
- How much of the week is done, and what's on tomorrow

**Progress**
- Totals for workouts, distance, training time, average RPE, and training load (duration × RPE)
- Recent training load compared with your longer-term average
- Charts for training load, distance volume, and the workout type breakdown
- Best lifts, with the heaviest set of every exercise and an estimated 1 rep max (Epley's formula, from sets of 12 reps or fewer)

The load and recovery numbers are simple app metrics. They aren't validated sports-science or medical assessments.

**Goals**
- Distance, time, training load, and strength goals with a progress bar
- Distance, time, and load goals can track themselves. Progress is the sum of your workouts from the goal's start onward, optionally only one type (for example, only rowing).
- Strength and other manual goals take a value you update yourself
- Edit or delete any goal

**Concept2 Logbook**
- Connect it under Settings, Connected apps with a token from your Concept2 profile. New rows then show up when you open the app and every few minutes while it's open.
- A row you already logged by hand (same day, close in time and distance) is matched instead of added again. What you typed stays.
- Rows logged here can be sent to Concept2 a day later, if they aren't there by then. This is off until `CONCEPT2_ALLOW_SENDING` is set, because Concept2 requires testing on its development server and then its approval.
- Nothing is ever edited or deleted in Concept2, and later changes on either side aren't copied to the other.
- The token is stored in the database, so it's also in the files `make backup` saves. Disconnecting deletes it from the database.

**Garmin**
- Connect it under Settings, Connected apps with a personal API key from [Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken). Runs, rides, rowing, strength, yoga and Pilates then show up when you open the app and every few minutes while it's open. Other activities, such as walks, are left out.
- One session recorded in two places is added once. A Concept2 row that ended while the watch was running is the same session, and Concept2's time and distance win over the watch's. Anything else has to match on type and day, and be close in time and distance. Lifting you logged with sets can be up to half off in time. You can add sets to a lifting workout from Garmin, and later syncs leave them alone.
- The key can only read. Garmin lets it last up to a year, and the app tells you when it stops working. It's stored like the Concept2 token.

**Strava file**
- Add older workouts from [the copy of your data](https://support.strava.com/en-us/articles/15401919-exporting-your-data-and-bulk-export) that Strava lets you download. Pick the zip under Settings, Connected apps. You see what's new, what's already here and what's unclear before anything is saved.
- Only the list of activities is read. It's taken out of the zip in the browser, so messages, photos and routes are never opened or sent anywhere, and the file isn't kept.
- An activity that's already here from Concept2, Garmin or your own typing isn't added again, and importing the same file twice adds nothing. Paces nobody could hold are marked unclear, and don't count in effort estimates.
- An RPE you gave on Strava is kept as yours. Walks, swims and other types the app doesn't log are left out.
- There's no live connection, because Strava's [API policy](https://www.strava.com/legal/api_policy) doesn't allow keeping data for more than seven days or using it for analysis.

**Background and effort estimates**
- Fill in your birth year, weight, sex and fitness under **Settings > Background**, and workouts without an RPE get an estimated one. New and synced workouts get theirs as they arrive.
- An estimate asks how close a workout was to the best you could have done for that long. Your best comes from your other workouts within 180 days, or from what's typical for your profile if that's higher. Average heart rate counts too when Garmin or Concept2 has it. It counts for more than pace in steady workouts, and for less in intervals.
- Your resting and maximum heart rate are optional and make the estimates better. The resting one is Garmin's seven day average if you don't type it. The maximum is the highest one that two workouts came within 5 beats of, so one bad reading doesn't count, or a guess from your age if that's higher. What you type always wins.
- Lifting is judged by how close your sets were to your best on the same exercises, once an exercise is in at least three workouts.
- Each estimate from the last week says what it rests on. One tap says it felt easier, about right or harder, which moves it by one point. Skipping that is fine.
- Without any of these, it's a usual value for the type: 4 for rowing, running and biking (more past 90 minutes), 5 for lifting, 2 for recovery. A watch's guess at rowing distance isn't used.
- Estimates are marked, they count toward training load and load goals, and they're worked out again when your workouts or profile change. An RPE you type is never replaced. Removing your background removes the estimates.
- They're rough guesses. `backend/app/effort.py` lists the formulas and which parts are judgment calls.

**Weekly plan**
- Set your usual hours, the most you want, your free days and a start date under **Settings > Background** or on the Plan page. The plan proposes workouts with a target RPE, and with a pace and heart rate range if your background is filled in.
- Weeks go easy, hard, easy, medium, at 75, 115, 75 and 100% of your usual load. Load is minutes × RPE.
- Give practices and workouts a start time. With a lift and a row on one day, the lift says when to do it, 6 hours apart where that fits. A [7-week study](https://pubmed.ncbi.nlm.nih.gov/25546450/) advises against less.
- Every workout the app suggests spells out its warm-up and cool-down, inside the planned time.
- Add team practices, once or for several weeks in a row. They go in first and count toward your hours. The app only fills what's left, so it adds nothing when the team fills the week.
- Pick a focus if you want one. It changes what the workouts are, not how much there is.
- Hard sessions never go next to another hard day, there are two lifts a week with the team's counted, and one day stays free. A run is at most 10% longer than your longest from the last 30 days.
- Planned lifts follow what's published for competitive rowers: cleans, squats, bench pulls and trap bar deadlifts, four weeks each of building, strength and power. Weights start from your own lifts, lighter with little history or after time away. The lift on or right before a hard day is a light one. `backend/app/lifting.py` lists the sources, where they disagree, and what's a judgment call.
- After 4 days without a workout, or a pause of 3 days or more, Today offers to ease you back in: lighter days, as many as you missed but 3 to 7, with hard sessions after them. It asks first, because the log can miss workouts.
- There are nine kinds of hard rows, such as 4 x 4 minutes, 8 x 500 m, 20/40s, 30/9:30s and King Rat (5 x 5 minutes). The plan changes them from one four week pattern to the next, and **Hard rows** under a planned row lets you pick one yourself. Long ones only go into bigger weeks.
- Each planned row has a target stroke rate: 18 to 20 for easy rows, 24 to 26 for steady hard ones, 26 to 30 for intervals and up to 36 for short, sharp ones before a race. Edit sets your own.
- Rowing tests (500 m, 2k, 5k and 4 x 500 m) keep their history on the Progress page. All-out ones are found in your log, and you can type others. 4 x 500 always has to be typed, because the log can't tell it from other intervals. The latest test, faster or slower, sets the pace of your hard rows at once, also in weeks planned already. After three hard rows since then, those set it. A 500 m alone changes no pace.
- On Sunday, once the day is done, Today looks back at the week: what was planned, what you did and how it felt. After a hard or medium week that went well it offers about 5% more hours for your usual week, and less when the week felt too hard or you did much less than planned twice in a row. Your hours only change when you say so. The rules are in `backend/app/review.py`.
- After a planned lift, Today offers a small step up for each exercise where you did every rep, unless you rated it harder than 8. Missing reps twice in a row offers about 5% less. Your weights only change when you say so.
- A gap in your log isn't treated as rest. After two weeks with nothing logged, or a week with little, the app asks first.
- Add a race or event with its date, sport, distance and the time you hope for. A main event gets race practice in the weeks before, a lighter two weeks up to the day, and an easy week after. A smaller one gets three lighter days. One for fun changes only its own day.
- The Plan page is a calendar by month or week. It shows practices, planned workouts and what you logged, and tapping a day opens its details.
- Paste a whole schedule as text, one session on each line, such as `Jan 5, rowing, 90 min, easy, Steady state`. Add `me` for a workout you set yourself.
- A planned week stays as it is until you plan it again. You can move, swap or drop workouts, and logged ones tick themselves off.
- Fixed rules pick the workouts. `backend/app/plan.py` lists them with their sources, and says which parts are judgment calls.

**Settings**
- Choose a distance unit for each sport (meters for rowing and miles for running and biking to start with), kilograms or pounds, rowing pace or watts, running pace or speed, and the day your week starts. Distances are always saved in meters, so switching changes no data.
- Change your name, email, or password. A new password logs out your other devices.
- Log out here, or on every other device at once
- Download your workouts, goals and plans as a JSON file
- Delete your account and everything in it

**Security**
- Argon2 password hashing
- Login sessions in an HttpOnly cookie that page scripts can't read. The database stores only a hash of each session, and logging out ends it on the server.
- Requests that change data are refused if they come from another site
- Every workout and goal query is scoped to the logged-in user, and tests check it
- Input validation on every write endpoint
- Rate limits on login (per account and per IP) and on registration
- Content Security Policy and other security headers on every page

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, Recharts |
| Backend | Python, FastAPI, SQLAlchemy, Pydantic, Alembic, Uvicorn |
| Database | PostgreSQL 16 (Docker Compose for local development) |
| Auth | Server-side sessions, Argon2 (argon2-cffi) |
| Testing and CI | pytest, GitHub Actions |

---

## Getting started

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), Python 3.11 or newer, Node.js 20 or newer, and Git.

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

Then install the dependencies, create your config file and the database tables, and start the API:

```bash
pip install -r requirements-dev.txt
cp .env.example .env          # Windows: copy .env.example .env
python -m alembic upgrade head
python -m uvicorn app.main:app --reload --timeout-keep-alive 75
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

The browser only talks to the frontend, which passes `/backend/*` on to the API at `http://127.0.0.1:8000`. To use another API, copy `frontend/.env.example` to `frontend/.env.local` and set `BACKEND_URL`.

### Makefile shortcuts (macOS / Linux)

```bash
make db-up        # start Postgres
make migrate      # back up the database, then apply migrations
make backup       # save a copy of the database to backups/
make restore FILE=backups/<name>.dump   # put a copy back
make backend      # run the API
make frontend     # run the frontend
make test         # run the backend tests
```

---

## On your iPhone

A small iPhone app in `ios/` opens Argo from your Mac over your home Wi-Fi. Nothing is hosted publicly. You need Xcode with your Apple ID added, and an iPhone with Developer Mode on.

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

On every push and pull request, GitHub Actions applies all migrations to a fresh Postgres database and runs the tests there. It also type checks, lints, and builds the frontend, and opens the main screens in a browser at phone and computer size.

---

## Configuration

Backend settings live in `backend/.env` (see `backend/.env.example`). None are required for local development:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | local Docker database | Postgres connection string |
| `SESSION_DAYS` | `30` | How long a login lasts |
| `COOKIE_SECURE` | `false` | Set `true` wherever the app has HTTPS, so the login cookie never travels unencrypted |
| `TRUSTED_ORIGINS` | none | Extra addresses allowed to change data. Only needed when hosting (see DEPLOY.md). |
| `ENABLE_API_DOCS` | `true` | Set `false` in production to hide `/docs` |
| `CONCEPT2_URL` | `https://log.concept2.com` | Set to `https://log-dev.concept2.com` to test against Concept2's development server |
| `CONCEPT2_ALLOW_SENDING` | `false` | Allow sending rows to Concept2. Needs Concept2's approval on the live site. |
| `RATE_LIMIT_ENABLED` | `true` | Login and registration limits. Leave on. |

Never commit a `.env` file. Only the `.env.example` files belong in Git.

---

## API

All routes except register, login, `/`, and `/health` need the `aequitas_session` cookie that login sets. In `/docs`, run the login route once and the browser sends it from then on.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/auth/register` | Create an account (JSON: `email`, `password`, optional `first_name`, `last_name`) |
| POST | `/auth/login` | Log in (form fields `username` = email, `password`). Sets the session cookie. |
| POST | `/auth/logout` | End the session and clear the cookie |
| GET | `/me` | Your account |
| PATCH | `/me` | Change your name or preferences (`rowing_unit`, `running_unit`, `biking_unit`, `weight_unit`, `rowing_display`, `running_display`, `week_start`), or your background (`birth_year`, `sex`, `weight_kg`, `fitness_level`, `max_heart_rate`, `resting_heart_rate`), or your training week (`weekly_hours`, `max_weekly_hours`, `easy_row_meters`, `free_days`, `plan_start`) |
| PUT | `/me/email` | Change your email. Needs `current_password`. |
| PUT | `/me/password` | Set a `new_password` and log out other devices. Needs `current_password`. |
| GET | `/me/heart-rates` | The resting and maximum heart rate that estimates use, and where each came from |
| POST | `/me/logout-others` | Log out every other device |
| GET | `/me/export` | Your account, workouts, goals and plans as JSON, without passwords or tokens |
| POST | `/me/delete` | Delete the account and everything in it. Needs `current_password`. |
| GET | `/workouts/` | List your workouts |
| POST | `/workouts/` | Log a workout |
| PUT | `/workouts/{id}` | Replace a workout |
| PUT | `/workouts/{id}/estimate-answer` | Say if a workout felt `easier`, `right` or `harder` than its estimated RPE |
| DELETE | `/workouts/{id}` | Delete a workout |
| GET | `/goals/` | List your goals with current progress |
| POST | `/goals/` | Create a goal (`tracking`: `manual` or `auto`) |
| PATCH | `/goals/{id}` | Edit a goal's title, target, progress, or unit |
| DELETE | `/goals/{id}` | Delete a goal |
| GET | `/plan/weeks/{date}` | The week that day is in: practices, planned workouts and warnings. Needs `today`. |
| GET | `/plan/weeks` | Up to six weeks in a row. Needs `start`, `count` and `today`. |
| PUT | `/plan/weeks/{date}` | Plan that week (`today`, optional `focus` and `answer`) |
| DELETE | `/plan/weeks/{date}` | Remove that week's plan. Practices stay. |
| PATCH | `/plan/workouts/{id}` | Move a planned workout to another day of its week, or swap its sport |
| DELETE | `/plan/workouts/{id}` | Drop a planned workout |
| GET | `/plan/sessions` | The hard rows to pick from |
| POST | `/plan/workouts/{id}/session` | Trade a planned row for one of them (`slot`) |
| POST | `/me/tests` | Add a rowing test (`key`, `day`, `minutes`, and `rest_minutes` for 4 x 500) |
| DELETE | `/me/tests/{id}` | Delete a typed rowing test |
| POST | `/plan/review` | Close the review of a week (`today`, `week_start`, `hours` for a usual week) |
| GET | `/plan/events` | Your races and events |
| POST | `/plan/events` | Add an event |
| PUT | `/plan/events/{id}` | Change an event |
| DELETE | `/plan/events/{id}` | Remove an event |
| POST | `/plan/team` | Add a team practice, for one or more `weeks` |
| POST | `/plan/team/schedule` | Add many `sessions` at once, leaving out ones that are already there |
| PUT | `/plan/team/{id}` | Change a team practice |
| DELETE | `/plan/team/{id}` | Remove a team practice |
| GET | `/concept2/` | Whether Concept2 is connected, and how the last sync went |
| PUT | `/concept2/` | Connect with a `token` and a `start_date`, and do the first sync |
| PATCH | `/concept2/` | Set `weight_class` (`H` or `L`) to send rows, or null to stop |
| POST | `/concept2/sync` | Sync now |
| DELETE | `/concept2/` | Disconnect. Workouts stay. |
| GET | `/garmin/` | Whether Garmin is connected, and how the last sync went |
| PUT | `/garmin/` | Connect with an `api_key` and a `start_date`, and do the first sync |
| POST | `/garmin/sync` | Sync now |
| DELETE | `/garmin/` | Disconnect. Workouts stay. |
| POST | `/strava/preview` | What importing a Strava `activities_csv` would do. Saves nothing. |
| POST | `/strava/import` | Add the chosen `activity_ids` from the same file |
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
│   │   ├── api/              route handlers (auth, account, workouts, goals, concept2, garmin, strava)
│   │   ├── core/config.py    settings from the environment
│   │   ├── db/session.py     database engine and sessions
│   │   ├── models/           SQLAlchemy tables
│   │   ├── schemas/          Pydantic request and response models
│   │   ├── security/         sessions, password hashing, rate limits, origin check
│   │   └── main.py           FastAPI app, security headers, routers
│   ├── tests/                pytest suite
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── app/                  pages: home, login, register, today, plan, log, progress, settings and its screens
│   ├── lib/api.ts            API client
│   └── package.json
├── .github/workflows/ci.yml
├── docker-compose.yml
└── Makefile
```

---

## Troubleshooting

**`connection refused` on port 5432.** The database isn't running. Start Docker Desktop, then run `docker compose up -d` from the repo root. `docker ps` should list `aequitas-db`.

**`Could not import module "app.main"`.** Uvicorn was started from the wrong folder. Run it from `backend/`.

**`alembic: command not found`.** Run it through Python with the venv active: `python -m alembic upgrade head`.

**A database error about missing columns** (for example `goals.tracking`). Your database is behind the code. Run `python -m alembic upgrade head`. Check where you are with `python -m alembic current`.

**Hydration warning in the browser console mentioning `data-gr-ext-installed`.** A browser extension (Grammarly) changed the page before React loaded. It's harmless. Disable the extension or use a private window to confirm.

**The frontend can't reach the API.** Check that the backend is running on port 8000 and open http://localhost:8000/health.

---

## Roadmap

- Weekly summaries, PR detection, and better recovery analytics

---

## License

All rights reserved for now. The project is under active personal development.
