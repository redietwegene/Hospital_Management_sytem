# Deploying to Render (trial)

One Render **web service** runs the API and serves the built frontend on the same address (the
sign-in cookie requires it), with one **PostgreSQL** database. Everything is described in
[`render.yaml`](../../render.yaml) at the root of the repository.

> **Free plan = trial only.** The free database is **deleted 30 days after creation** (plus a 14-day
> grace period to upgrade), holds 1 GB and has **no backups**. The free service sleeps after 15
> minutes without visitors and takes about a minute to wake up (SMS reminders wait until then).
> **Never enter real patient data on the free plan.** For real use, switch both plans to paid ones.

## First deploy

1. Push the repository to GitHub (Render deploys from it).
2. In the Render Dashboard: **New → Blueprint**, connect the GitHub repository, select the branch.
3. Render reads `render.yaml` and asks for two values:
   - `SEED_ADMIN_PASSWORD`: the first administrator's temporary password (at least 10 characters,
     letters and digits). It must be changed at first sign-in.
   - `SEED_FACILITY_NAME`: your hospital's name.
4. **Apply.** Render creates the database, builds the frontend and backend, then starts the
   service. At each start it applies database migrations and the seed (the seed only creates the
   administrator and hospital the very first time, so restarts never reset anything).
5. Open the service address (`https://hms-xxxx.onrender.com`) and sign in as `admin` with the
   password from step 3.

## After the first sign-in

1. Change the administrator password (asked automatically).
2. **Hospital & locations**: set the hospital's **time zone and currency** (e.g. Africa/Addis_Ababa,
   ETB), then add locations (reception, triage, OPD rooms, lab, cashier, pharmacy…).
3. **Roles & privileges**, then **Staff accounts** for the people who will test.
4. **Prices & payment rules**, **Tests & imaging**, **Medicines**, **Wards & beds** as needed.
5. Optional: **SMS messages** (start in *Test mode*).

## Updating

Push to the branch Render watches: it rebuilds and restarts automatically; new migrations are
applied at start. Check **Logs** in the Dashboard if a deploy fails.

## Settings (environment variables)

| Variable | Set by | Purpose |
|---|---|---|
| `DATABASE_URL` | Blueprint (from the database) | PostgreSQL connection |
| `JWT_ACCESS_SECRET` | Blueprint (generated) | Signs sign-in tokens. Changing it signs everyone out |
| `NODE_ENV=production` | Blueprint | Secure cookies, strict security headers |
| `NODE_VERSION=22` | Blueprint | Same Node.js version as development |
| `TRUST_PROXY=1` | Blueprint | Real client IP behind Render's proxy (audit log) |
| `SEED_ADMIN_PASSWORD`, `SEED_FACILITY_NAME` | You, at creation | First administrator and hospital (first start only) |

## Moving to real use later

- Paid database plan with backups (or your own server: see the main README for the self-hosted plan).
- Choose the region closest to the hospital (`render.yaml` uses `frankfurt`).
- Consider data-protection rules for patient data hosted outside the country.
