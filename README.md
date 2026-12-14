# Hawi JVC football sign-up

The page players reach from the Meta ads: pick a night, leave a name and WhatsApp number, then join the WhatsApp community. Staff work the list in the admin portal at `/admin`.

- **Player form** at `/`: three screens (Game, Details, Join). It works with `?night=tue` or `?night=fri` for shared links, and keeps `utm_source`, `utm_campaign` and `utm_content` from ads.
- **Admin portal** at `/admin`: requests list with search, filters and CSV export; each request's details, status, notes and history; add by hand; pause or open a night; the community link. One account, Admin, signs in with the `ADMIN_PASSWORD` setting.
- **Tracking**: Meta Pixel on the player page, and a Lead event sent from both the browser and the server with the same event id, so Meta counts it once. Both stay off until their keys are set.

Built with Next.js 16 (App Router), Postgres with Drizzle, zod and Vitest. Hosted on Replit. All tables live in a Postgres schema called `jvc`, so the app can share a database without touching another app's tables.

## Run it on your computer

You need Node 24 and Postgres 15 or newer.

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local`. `HASH_SECRET` must be a long random string, and `ADMIN_PASSWORD` at least 12 characters:

```bash
openssl rand -hex 32
```

Create the two databases, then build the tables and add sample data:

```bash
createdb hawi_jvc_dev && createdb hawi_jvc_test
```

```bash
npm run db:setup
```

```bash
npm run dev -- --port 3300
```

Open http://localhost:3300 for the form and http://localhost:3300/admin for the portal, and sign in with your `ADMIN_PASSWORD`.

## Checks

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

`npm test` wipes and rebuilds `TEST_DATABASE_URL` on every run. Never point it at real data.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run db:generate` | Writes a new migration into `drizzle/` after a change to `src/db/schema.ts` |
| `npm run db:migrate` | Applies the migrations to `DATABASE_URL` |
| `npm run db:seed` | Adds the two nights and the settings row. Safe to run again. |
| `npm run db:seed:sample` | The same, plus made-up requests. Refuses when `APP_ENV=production`. |
| `npm run db:setup` | Migrate, then seed with sample data |
| `npm run serve` | Migrate, seed, then start the built app. The run command on Replit. |

## Settings

| Variable | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string. Replit adds it when you add a PostgreSQL database. |
| `HASH_SECRET` | Yes | Keys the hashes of IP addresses, numbers and receipts. Changing it signs Admin out and ends open receipts. |
| `SITE_URL` | Yes | The public address of the form, no trailing slash. Used for share previews. |
| `APP_ENV` | Yes | `production` on the live site. Blocks sample data and the development sign-in. |
| `ADMIN_PASSWORD` | Yes | The portal password for Admin, at least 12 characters. Sign-in stays off until it's set. Changing it doesn't sign out an open session; Sign out does. |
| `NEXT_PUBLIC_META_PIXEL_ID` | For ads | Pixel ID from Meta Events Manager. Empty means no Pixel. Read when the app is built, so redeploy after changing it. |
| `META_CAPI_TOKEN` | For ads | Conversions API token. Empty means no server events. |
| `META_TEST_EVENT_CODE` | No | Shows server events under Test Events while you check the setup. Remove it afterwards. |
| `TEST_DATABASE_URL` | For tests | A throwaway database for `npm test`. |

## Put it live on Replit

These steps use your Replit account, so they are yours to do.

1. **App.** Create a new Replit App from this folder: import it from GitHub, or upload the files. Leave out `node_modules`, `.next` and `.env.local`.
2. **Database.** Open the Database tool in that App and add PostgreSQL. Replit sets `DATABASE_URL` for you, separately for development and for the deployment.
3. **Secrets.** In Secrets, add `HASH_SECRET` (a new one, from `openssl rand -hex 32`), `ADMIN_PASSWORD` (a new one, 16 or more characters, kept in a password manager), `SITE_URL=https://jvc.hawi-app.com`, `APP_ENV=production`, and the two Meta values once you have them.
4. **Deploy.** Choose Autoscale. Build command: `npm run build`. Run command: `npm run serve`. Each start applies any new migrations and the base data, so there's nothing to run by hand.
5. **Address.** In the deployment's Domains settings, link `jvc.hawi-app.com`. Replit shows DNS records to add where hawi-app.com's DNS is managed. Wait for it to show as verified.
6. **Check.** Open `/api/health`, which should show `"ok":true` and `"db":"up"`. Sign in at `/admin`. Submit the form once with your own number, find it in the portal, and delete it.
7. **Meta.** In Events Manager, keep Automatic Advanced Matching off. Add `NEXT_PUBLIC_META_PIXEL_ID`, `META_CAPI_TOKEN` and `META_TEST_EVENT_CODE` to Secrets and redeploy. Submit once and confirm one Lead under Test Events, marked as received from both the browser and the server. Then remove the test code and redeploy.

## How it keeps data safe

- Names and numbers never appear in URLs, logs, analytics or Meta events. Search terms go in the request body, not the address bar.
- The player's browser keeps only a receipt for the current tab. A receipt can edit only the request that same submit created, so typing someone else's number never shows or changes their details.
- IP addresses, numbers and receipts are stored only as keyed hashes for rate limits and receipts.
- The portal has one account, Admin. Sign-in compares keyed hashes in constant time and allows 5 tries a minute per connection and 20 overall. Sessions are opaque tokens in an HttpOnly cookie that last 12 hours, and only their hash is stored.
- Every write checks the request comes from this site. Admin pages are marked noindex, send no referrer, and can't be framed.
- Requests from players who never played are deleted 12 months after they last changed. Requests marked Played are kept.
- Each request's history records who changed what, without copying names, numbers or note text. Exports are logged with who, when and how many.
- CSV exports guard against spreadsheet formulas in names and notes.

## Where things are

| Path | What's there |
| --- | --- |
| `src/app/page.tsx`, `join-flow.tsx` | The player form |
| `src/app/admin/` | The portal pages |
| `src/app/api/` | Public and admin API routes |
| `src/server/` | Data access: `interest.ts` (form), `admin.ts` (portal), `auth.ts` (sign-in and sessions), `meta.ts` (Lead event), `retention.ts` (12-month clean-up) |
| `src/db/schema.ts`, `drizzle/` | Tables and migrations |
| `src/lib/` | Phone and name rules, CSV, hashing, tracking |
| `tests/` | Vitest suites, run against a real Postgres |
