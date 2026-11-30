# HMS Backend

Modular monolith Express + TypeScript API with PostgreSQL (Prisma). Design: see [../docs](../docs).

## First-time setup

Requires Node.js 22+ and Docker Desktop.

```bash
npm install
cp .env.example .env            # set DATABASE_PASSWORD, DATABASE_URL, JWT_ACCESS_SECRET
cp .env.test.example .env.test  # test database (wiped by the tests)
npm run db:up                   # Postgres in Docker; also creates hms_test on first start
npm run db:migrate              # apply migrations
npm run db:seed                 # permissions, Administrator role, first facility, admin user
npm run dev                     # http://localhost:3000/api/health
```

The seed prints the admin's temporary password once (or uses `SEED_ADMIN_PASSWORD`). It must be changed at first sign-in.

## Scripts

| Script | Purpose |
|---|---|
| `dev` | Run with reload |
| `build` / `start` | Compile to `dist/` and run it |
| `typecheck` | Type-check without emitting |
| `test` | Unit tests; integration tests too when `.env.test` exists |
| `db:up` / `db:down` | Start/stop the development Postgres container |
| `db:migrate` | Create/apply migrations after editing `src/database/schema.prisma` |
| `db:deploy` | Apply migrations only (installations, CI) |
| `db:seed` | Idempotent seed; safe to rerun after adding permissions |
| `db:studio` | Browse the database |

## Structure

```
src/
  config/        env (validated), logger, database client, permission catalog
  database/      schema.prisma, migrations/, seeds/
  middleware/    request context, auth, permission, validation, errors
  modules/<name> routes → controller → service → repository (+ validation, types)
  routes/        /api/health and the /api/v1 router
  utils/         errors, responses, pagination, passwords, request context
tests/
  unit/          no database needed
  integration/   run against the .env.test database
```

## Adding a module

1. Add models to `schema.prisma`, then `npm run db:migrate -- --name <change>`.
2. Add permission keys to `src/config/permissions.ts` (and to the fitting templates in `src/config/role-templates.ts`), then `npm run db:seed` so the Administrator role receives them.
3. Fill in the module's files; register its router in `src/routes/index.ts`.
4. Record every change to patient or financial data with `auditService.record(…, tx)` inside the same transaction.

## Implemented (v0.1 – in progress)

| Endpoint | Permission |
|---|---|
| `POST /api/v1/auth/login` · `/refresh` · `/logout` | – |
| `GET /api/v1/auth/me` · `POST /api/v1/auth/change-password` | signed in |
| `GET/POST /api/v1/users`, `GET/PATCH /api/v1/users/:id` | `users.read` / `users.create` / `users.update` |
| `POST /api/v1/users/:id/reset-password` | `users.reset_password` |
| `GET /api/v1/permissions` (grouped by module), `GET /api/v1/role-templates`, `GET /api/v1/roles[/:id]` | `roles.read` |
| `POST/PATCH/DELETE /api/v1/roles[/:id]` | `roles.manage` |
| `GET /api/v1/audit-logs` | `audit.read` |
| `POST /api/v1/auth/location` | signed in; location must be allowed for the user |
| `GET /api/v1/facilities[/:id]`, `GET /api/v1/locations[/:id]` | `settings.read` or `users.read` |
| `POST/PATCH /api/v1/facilities[/:id]`, `POST/PATCH /api/v1/locations[/:id]` | `settings.manage` |
| `GET/PUT /api/v1/locations/:id/routes` (suggested next steps, optional age limits) | read: `settings.read`/`users.read`; write: `settings.manage` |
| `GET /api/v1/patients?q=` (name words, phone, MRN, ID number), `GET /api/v1/patients/:id` (audited), `GET /api/v1/patients/:id/visits` | `patients.read` |
| `POST /api/v1/patients` (only name + phone required), `GET /api/v1/patients/duplicates` | `patients.create` |
| `PATCH /api/v1/patients/:id` | `patients.update` |
| `POST /api/v1/visits` (check-in → first queue), `GET /api/v1/visits/destinations` | `registration.check_in`; needs a location |
| `GET /api/v1/queue`, `POST /api/v1/queue-entries/:id/{call,start,requeue,complete,cancel}` | the service's privilege (triage → `triage.record`, consultation → `encounters.manage`, …) or `registration.queue.manage`; needs a location |
| `POST /api/v1/visits/:id/triage` (vitals + category, can finish the queue step and send on) | `triage.record`; needs a location |
| `POST /api/v1/visits/:id/end` | `registration.check_in` or `encounters.manage` |
| `GET /api/v1/inpatient/wards`; `POST /inpatient/admit`, `/inpatient/admissions/:id/{transfer,discharge}`; `PATCH /inpatient/beds/:id/status` | `inpatient.read` / `.admit` / `.transfer` / `.discharge`; bed status: `inpatient.beds.manage`, `.transfer` or `.discharge`; needs a location |
| `GET /api/v1/pharmacy/medications` · `POST /pharmacy/orders` · `POST /pharmacy/administrations` | signed in · `clinical.prescriptions.create` · `inpatient.medication.administer` |
| `GET/POST /api/v1/pharmacy/inventory`, `GET/POST /pharmacy/dispenses` (first-expiry-first-out, rows locked) | `inventory.read`/`pharmacy.dispense` · `inventory.receive` · `pharmacy.dispense`; unit cost only for billing staff; needs a location |
| `GET/POST /api/v1/appointments`, `PATCH /appointments/:id/status` | `appointments.read` / `appointments.manage`; needs a location |
| `GET/POST /api/v1/surgery/{theatres,records}`, `PATCH /surgery/records/:id/status` | `surgery.read` / `surgery.theatres.manage` / `surgery.schedule`; notes need `surgery.notes.write`, anesthesia `surgery.anesthesia.write` |
| `GET/POST /api/v1/hr/shifts` · `GET/POST /api/v1/hr/payroll` | `hr.shifts.read`/`.manage` (needs a location) · `hr.payroll.read`/`.manage` |
| `GET/POST /api/v1/ambulance/{vehicles,dispatches}`, `PATCH /ambulance/dispatches/:id/status` | `ambulance.read` / `ambulance.fleet.manage` / `ambulance.dispatch`; needs a location |
| `GET /api/v1/dashboard/stats` | signed in at a location; each figure only for users who may see it, revenue only for billing staff |

Security behavior: argon2id password hashing; 15-minute access tokens; refresh tokens rotated on every use and kept in an httpOnly cookie, with reuse detection revoking the whole session; lockout after repeated failures; forced password change for new and reset accounts; users can only grant permissions they hold; the last active Administrator can't be removed; audit log is append-only at the database level.
