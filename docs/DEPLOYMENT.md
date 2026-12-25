# Deployment

The web app goes to Vercel; the API, PostgreSQL and Redis to Render. Any host works for the API if
it runs Node.js, supports WebSockets, and **does not put the process to sleep**.

## 1. API, database and Redis on Render

1. In Render, choose **New > Blueprint** and select this repository. It reads `render.yaml`.
2. Fill in what it asks for:

   | Setting          | Value                                                                                              |
   | ---------------- | -------------------------------------------------------------------------------------------------- |
   | `CORS_ORIGINS`   | The address of the web app, such as `https://krikbuzz-live.vercel.app`, without a slash at the end |
   | `GEMINI_API_KEY` | From https://aistudio.google.com, or leave empty                                                   |
   | `VAPID_...`      | From `npm run push:keys`, or leave empty. The subject is `mailto:` and your email                  |

3. Open `https://<your-api>/api/health`. It should say `{"status":"ok"}`.

Migrations run at every start, and the demo match creates itself.

**If you already have a Render service**, set these instead of using the blueprint:

- Build command: `npm ci && npm run db:generate && npm run build -w @krikbuzz/api`
- Start command: `npm run start:deploy`
- Environment: as in `render.yaml`

> **Free plans.** Render's free web services stop after a while without visitors, which stops the
> match, and the next visitor waits for a start. Its free databases expire too. Use a paid instance,
> or keep it awake, while the project is being judged. Check Render's current terms.

## 2. Web app on Vercel

1. Import the repository and set **Root Directory** to `apps/web`.
2. Add the environment variable `API_URL`, with the address of the API and no slash at the end.
3. Deploy, then make sure that `CORS_ORIGINS` on the API is exactly the address Vercel gives you.

## 3. Check it

```bash
npm run load-test -- --url https://<your-api> --clients 50 --seconds 30 --check
```

This connects 50 viewers to the live link and fails if any of them misses a ball or gets one more
than a second after the first viewer did.

Then open the site on a phone, sign up, predict an over, send a message and ask a question.

## An admin on the live site

Run this on your computer, with the live database's external address:

```bash
DATABASE_URL="<external database URL>" SEED_ADMIN_EMAIL="you@example.com" SEED_ADMIN_PASSWORD="<password>" npm run db:seed
```

In PowerShell, set each with `$env:NAME="value"` first.

## Containers

`docker/api.Dockerfile` and `docker/web.Dockerfile` build from the repository root. The API image
applies migrations when it starts.

## Operating it

- **Health:** `GET /api/health` returns 503 when the database cannot be reached.
- **Logs** are one JSON object per line. Alert on `"level":50` and above. To add a service such as
  Sentry, hook into the logger in `apps/api/src/config/logger.ts`.
- **Backups:** use the host's daily backups, or `pg_dump --format=custom "$DATABASE_URL" > backup.dump`
  and `pg_restore --clean --dbname "$DATABASE_URL" backup.dump`. Try a restore once before you need it.
- **Database size:** the match adds about 34,500 balls a day. `BALL_RETENTION_DAYS` deletes old
  innings; predictions and points are kept.
- **AI quota:** commentary makes up to `COMMENTARY_RPM` requests a minute, and only while someone is
  watching. That can be 14,400 a day. When the quota is used up, commentary turns plain and the app
  carries on. See your limits at https://aistudio.google.com/rate-limit.
