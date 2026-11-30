# Architecture

## 1. Product model

- **Self-hosted, one hospital per installation.** Each hospital runs its own copy on its own server (or its own cloud VM). There is no shared multi-tenant cloud.
- **We are the vendor.** We build, license, update and support the software. Hospitals own their data.
- **Works anywhere in the world.** Nothing country-specific is hard-coded; language, currency, calendar, IDs, tax, insurance and privacy rules are configuration.
- **Fits small, medium and large hospitals** with the same codebase. Size is handled by licensed modules and by deployment scale, not by separate editions.
- **Offline-first on the LAN.** The system must work fully without internet. Internet is only needed for updates, SMS/email and optional integrations.

This project follows a **modular monolith** architecture. Modules are designed to be easily extractable into services in the future. We strictly enforce the separation of Route -> Middleware -> Controller -> Service -> Repository.

## 2. Technology stack

| Layer | Choice |
|---|---|
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL 15+ |
| ORM / migrations | Prisma |
| Validation | zod (schemas shared with the frontend) |
| Auth | JWT access token + rotating refresh token, bcrypt/argon2 password hashing, optional TOTP 2FA |
| Logging | pino (structured JSON) |
| Background jobs | In-process queue for small sites; Redis + BullMQ when enabled |
| Frontend | React, Vite, TypeScript, React Router, TanStack Query, MUI |
| i18n | i18next (frontend), ICU message format; server-side messages keyed, never hard-coded |
| Packaging | Docker images + Docker Compose; Nginx serves the frontend and proxies `/api` |
| Tests | Vitest (unit), Supertest (API), Playwright (end-to-end) |

## 3. Repository layout

```
hospital-management-system/
  backend/     Express API (modules/, middleware/, config/, database/)
  frontend/    React app (modules/ mirror backend modules)
  shared/      zod schemas, types, permission keys, enums used by both sides
  deploy/      docker-compose, installer, update and backup scripts
  docs/        architecture, database, workflows, api
```

## 4. Backend layering

| Layer | Responsibility | May call |
|---|---|---|
| Route | URL + HTTP method, attach middleware | Controller |
| Middleware | auth, permission check, license/module check, validation, rate limiting | – |
| Controller | Parse request, call service, shape response. No business logic. | Service |
| Service | Business rules, transactions, emits domain events | Own repository, other modules' **services** |
| Repository | Database access only (Prisma) | Database |

Rules:
- A module never reads another module's tables directly. It goes through that module's service.
- Cross-module side effects (e.g. "lab result verified → add charge to bill") go through an internal **event bus**, so modules stay decoupled.
- Every write to patient data produces an audit entry.

## 5. Modules

Every request to a module is checked against the license (`module enabled?`) and the user's permissions.

| Tier | Module | Purpose |
|---|---|---|
| Core | auth | Login, tokens, 2FA, sessions, password policy |
| Core | users | Staff accounts, roles, permissions, department membership |
| Core | settings | Facility, departments, localization, numbering, price lists, feature configuration |
| Core | audit | Immutable log of who did what to which record |
| Core | patients | Master patient index: demographics, identifiers, contacts, allergies, merge duplicates |
| Core | registration | Check-in for a visit, queue tokens, payer selection |
| Core | appointments | Doctor schedules, slots, booking, reminders |
| Core | encounters | The visit (OPD, emergency, inpatient), its status and assigned clinicians |
| Core | clinical | Notes, diagnoses, orders, prescriptions, clinical alerts |
| Core | billing | Charges, invoices, payments, deposits, refunds, payers, claims |
| Standard | triage | Vital signs, triage category, queue priority |
| Standard | laboratory | Test catalog, samples, results, verification, reference ranges, analyzer interface |
| Standard | pharmacy | Formulary, dispensing, returns |
| Standard | inventory | Stores, stock batches/expiry, purchase orders, transfers (used by pharmacy and wards) |
| Standard | reports | Operational, clinical and financial reports; exports |
| Standard | notifications | In-app, SMS, email (pluggable providers) |
| Advanced | inpatient | Wards, beds, admission, transfer, nursing notes, medication administration, discharge |
| Advanced | radiology | Imaging orders, reports, PACS/DICOM links |
| Advanced | surgery | Theatre scheduling, pre-op checklist, operation notes, anesthesia record |
| Advanced | emergency | ER board, fast registration of unknown patients |
| Advanced | referrals | Internal and external referrals |
| Enterprise | multi-facility | Several facilities/branches in one installation |
| Enterprise | integrations | HL7 FHIR API, HL7 v2, national health registries |
| Enterprise | patient-portal | Patients view appointments, results, invoices |
| Enterprise | blood-bank, hr-rostering | Optional later modules |

Missing from the current scaffold and to be added: `billing`, `inventory`, `emergency`, frontend `users`.

## 6. Licensing

- The vendor holds a private key; the app ships with the matching public key.
- Each hospital receives a signed license file:

  ```json
  {
    "licenseId": "…",
    "hospitalName": "…",
    "installationId": "…",
    "modules": ["core", "laboratory", "pharmacy", "inpatient"],
    "limits": { "users": 150, "beds": 200, "facilities": 1 },
    "issuedAt": "2026-10-01",
    "expiresAt": "2027-10-01",
    "supportUntil": "2027-10-01"
  }
  ```

- Verified offline at startup and daily. Expiry has a grace period, and **clinical data is always readable** even when a license expires (patient safety). Only new registrations or advanced features are restricted.
- The license is uploaded from the admin screen.

## 7. Configuration and globalization

Everything below is set up in the first-run setup wizard and editable later by an administrator.

| Concern | Design |
|---|---|
| Language | All UI text via translation keys. Ship English first; add languages as JSON files. Support right-to-left (Arabic, Hebrew, Urdu). Per-user language choice. |
| Dates and time | Store all timestamps in UTC. Display in the facility time zone. Pluggable calendar display (Gregorian, Ethiopian, Hijri, Persian, etc.) while storing Gregorian. |
| Numbers and currency | ISO 4217 currency per facility. Money stored as integer minor units + currency code. Locale-aware formatting. |
| Names and addresses | Flexible name fields (given, middle, family, prefix/suffix, local-script name). Address fields configurable per country. |
| Patient identifiers | Patient ID/MRN format configurable (prefix, year, sequence). Any number of extra identifier types (national ID, passport, insurance number) with optional validation pattern. |
| Units | Lab result units configurable (e.g. mg/dL vs mmol/L); weight/height in metric or imperial for display. |
| Tax | Configurable tax rates and rules per service type; tax-exempt services. |
| Payers | Generic payer engine: cash, private insurance, government scheme, corporate, charity/waiver. Each payer has its own price list, coverage rules, co-pay, pre-authorization requirement. |
| Coding systems | ICD-10 bundled; ICD-11, LOINC, SNOMED CT and national code lists importable. |
| Privacy rules | Configurable retention periods, consent capture, record access rules, "break-the-glass" emergency access. Supports HIPAA/GDPR-style requirements without being tied to one law. |
| Forms | Configurable extra fields on registration and clinical forms, so hospitals can add local fields without code changes. |

## 8. Security

- HTTPS on the LAN (installer generates a certificate or accepts the hospital's own).
- Permission-based access control. Roles are built by each hospital from fixed permission keys (e.g. `patients.read`, `lab.result.verify`, `billing.refund.approve`).
- Patient data is never hard-deleted; changes are versioned and audited.
- Audit log is append-only and records reads of sensitive records, not just writes.
- Session timeout, account lockout, password policy, optional 2FA.
- Database encryption at rest via disk encryption; backups encrypted.
- Clinical safety checks: allergy alerts, drug interaction alerts (with an importable drug database), critical lab value alerts, duplicate-patient detection.

## 9. Deployment, updates and support

**Install**
- One install script on Linux (Ubuntu LTS recommended), Docker Compose underneath.
- First-run wizard: hospital details, locale, admin account, departments, license upload, enabled modules.
- Sizing guide:

| Size | Users | Server |
|---|---|---|
| Small | < 30 | 4 CPU, 8 GB RAM, SSD |
| Medium | 30–200 | 8 CPU, 16–32 GB RAM, SSD |
| Large | 200+ | Separate DB server, multiple app containers behind Nginx, Redis, read replica for reports |

**Update**
- Semantic versions (`MAJOR.MINOR.PATCH`), published as Docker images.
- Update script: check license/support period → automatic backup → pull images → run migrations → health check → roll back on failure.
- Migrations must be forward-only and safe to run when versions are skipped.

**Backup**
- Scheduled encrypted database dumps + uploaded files, retention policy, copy to a second disk/NAS/USB or optional off-site target.
- Restore tool and a monthly "backup verified" check shown on the admin dashboard.

**Support**
- System health page: version, license status, disk space, backup status, job queue.
- "Download diagnostics" bundle with logs and configuration, with patient data removed, for sending to the vendor.

## 10. Integrations

- HL7 FHIR REST API (Patient, Encounter, Observation, DiagnosticReport, MedicationRequest…).
- HL7 v2 / ASTM listener for lab analyzers.
- DICOM/PACS: store study links, not images.
- Pluggable providers for SMS, email and payment gateways, chosen per country.

## 11. Roadmap

| Version | Scope |
|---|---|
| 0.1 Foundation | auth, users, permissions, audit, settings, localization, license, backup |
| 0.2 Front desk | patients, registration, appointments |
| 0.3 Doctor | encounters, triage, clinical notes, diagnoses, orders, prescriptions |
| 0.4 Services | laboratory, pharmacy, inventory, billing (cash + generic payers) |
| 1.0 Release | installer, setup wizard, update script, reports, English + 1 more language |
| 1.x | inpatient, emergency, radiology, surgery, referrals, notifications |
| 2.x | multi-facility, FHIR, analyzers, patient portal, claims |
