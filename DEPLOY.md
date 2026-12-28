# Deploying AequitasOS

This puts the app online with three free services:

| Part | Host | Free plan limits that matter here |
| --- | --- | --- |
| Frontend (Next.js) | [Vercel](https://vercel.com) Hobby | Free, no card needed |
| Backend (FastAPI) | [Render](https://render.com) free web service | Sleeps after 15 minutes idle. The first request after that takes about a minute. 750 hours a month. |
| Database (Postgres) | [Neon](https://neon.com) Free | 1 GB storage, 100 compute hours a month. Doesn't expire. |

Render also offers a free Postgres, but it's deleted after 30 days, so the database goes on Neon instead.

To remove the backend's one-minute wake-up, switch the Render service to the Starter plan ($7/month at the time of writing). Nothing else changes.

You can sign up for all three with your GitHub account.

---

## 1. Database: Neon

1. Create a project at https://console.neon.tech. Pick a region close to where Render will run (for example US West).
2. On the project dashboard, click **Connect** and copy the connection string. It looks like:
   ```
   postgresql://USER:PASSWORD@ep-xxxx.us-west-2.aws.neon.tech/neondb?sslmode=require
   ```
   Keep it private. It contains the database password.

## 2. Backend: Render

1. At https://dashboard.render.com choose **New > Blueprint**, connect GitHub, and pick the `AequitasOS` repo. Render reads `render.yaml`.
2. Render asks for the two values marked `sync: false`:
   - `DATABASE_URL`: the Neon string from step 1
   - `TRUSTED_ORIGINS`: leave as `https://example.com` for now. You'll fix it in step 4.
3. Click **Apply**. The first deploy installs packages, runs the migrations against Neon, and starts the API.
4. When it's live, open `https://<your-service>.onrender.com/health`. You should see `{"status":"ok","database":"connected"}`.

## 3. Frontend: Vercel

1. At https://vercel.com/new import the `AequitasOS` repo.
2. Set **Root Directory** to `frontend`. Vercel detects Next.js.
3. Under **Environment Variables** add:
   - `BACKEND_URL` = `https://<your-service>.onrender.com` (no trailing slash)
4. Deploy. Note the URL, for example `https://aequitas-os.vercel.app`.

## 4. Connect the two

1. In Render, open the service, go to **Environment**, and set `TRUSTED_ORIGINS` to the Vercel URL from step 3 (no trailing slash). If you add a custom domain later, list both, separated by a comma.
2. Save. Render redeploys.
3. Open the Vercel URL, register, and log in.

## Updating

Every push to `main` redeploys both sides automatically. Migrations run when the backend starts.

## Moving your local data over (optional)

To bring your existing workouts from your computer's database:

```bash
# from the repo root, with Docker running
docker exec aequitas-db pg_dump -U aequitas --data-only --exclude-table=alembic_version aequitas > local-data.sql
psql "<NEON CONNECTION STRING>" -f local-data.sql
rm local-data.sql
```

Do this after the first Render deploy has created the tables. Don't commit `local-data.sql`, because it holds your account's password hash.

## Security notes

- `/docs` is off in production (`ENABLE_API_DOCS=false`).
- The per-IP limits trust the `X-Forwarded-For` header, so a determined attacker can spread attempts across fake IPs. On your own computer, every visitor comes through the frontend and counts as one IP. The per-account limit (10 failed logins per 15 minutes) doesn't depend on IPs and is the real protection against password guessing.
- Login and registration are rate limited in memory. That's correct as long as the backend runs as a single instance, which is all the free and Starter plans run. With more instances, the counters need to move to Redis.
- The browser only talks to the Vercel site, which passes `/backend/*` on to Render. That keeps the login cookie on one domain, so it can be HttpOnly (scripts can't read it) without buying a domain. `COOKIE_SECURE=true` keeps it off plain HTTP.
- `BACKEND_URL` is read when the frontend is built, so redeploy on Vercel after changing it.
