# Database

PostgreSQL 15+, managed with Prisma migrations. One database per hospital installation.

## 1. Conventions

| Rule | Detail |
|---|---|
| Primary keys | UUID v7 (`id`), sortable by creation time |
| Human-readable numbers | Separate columns such as `mrn`, `invoiceNo`, `encounterNo`, generated from configurable formats |
| Naming | Tables `snake_case` plural; Prisma models `PascalCase` singular |
| Timestamps | `created_at`, `updated_at` in UTC (`timestamptz`) |
| Authorship | `created_by`, `updated_by` → `users.id` |
| No hard deletes | Clinical and financial records are never deleted. Use `status` (e.g. `cancelled`, `entered_in_error`) or `deleted_at` for reference data |
| Versioning | Clinical notes and results keep amendment history (`*_versions` tables) |
| Money | `amount_minor BIGINT` + `currency CHAR(3)` |
| Codes | Coded values reference `code_systems` / `codes` rather than free text where possible |
| Location scope | Operational rows carry `facility_id`, so multi-facility works without schema changes |
| Localizable text | Reference data names stored in a `translations` table keyed by entity + field + locale |
| Custom fields | `custom_fields JSONB` on selected tables, validated against `custom_field_definitions` |

## 2. Entity groups

### Organization and configuration
- `facilities` – name, address, time zone, locale, currency, calendar
- `locations` – tree of places inside a facility (OPD → OPD Adult, OPD Pediatrics), `is_login_location`, `services` (triage, consultation, laboratory, pharmacy…)
- `settings` – key/value per facility
- `number_sequences` – format and counter for MRN, invoice, encounter numbers
- `license` – current license document and verification status
- `custom_field_definitions`, `translations`
- `code_systems`, `codes` – ICD-10/11, LOINC, SNOMED, local lists

### Identity and access
- `users` – login, name, status, language, 2FA secret
- `roles`, `permissions`, `role_permissions`, `user_roles` — privileges apply wherever the user works
- `user_locations` – where a user may sign in (a group location covers every login location below it); `users.all_locations` allows all
- `refresh_tokens` – rotating, with the `location_id` chosen for that login
- `audit_logs` – actor, location, action, entity, entity id, patient id, before/after, IP, timestamp (append-only)

### Patients
- `patients` – MRN, names, sex, date of birth (or estimated age), marital status, contact, `is_unknown` flag for ER
- `patient_identifiers` – type (national ID, passport, insurance…), value, issuer
- `patient_contacts` – next of kin, guardians
- `patient_allergies`, `patient_problems` (chronic conditions)
- `patient_payers` – insurance/scheme memberships with validity dates
- `patient_merges` – history of merged duplicates

### Scheduling and visits
- `schedules`, `schedule_slots` – clinician availability
- `appointments` – patient, clinician, department, time, status
- `encounters` – encounter number, patient, type (OPD, ER, IPD), department, attending clinician, status, start/end, payer
- `queue_tickets` – registration and triage queues
- `vital_signs` – encounter, measurements, recorded by, time
- `triage_assessments` – category, complaint

### Clinical
- `clinical_notes` (+ `clinical_note_versions`) – type (history, progress, discharge summary), content, template
- `diagnoses` – encounter, code, type (provisional, final), primary flag
- `orders` – encounter, type (lab, radiology, medication, procedure), status, priority, ordered by
- `order_items` – the specific test/drug/procedure
- `prescriptions` – drug, dose, route, frequency, duration, quantity
- `clinical_alerts` – allergy, interaction, critical value

### Laboratory
- `lab_tests`, `lab_panels`, `lab_reference_ranges` (by sex/age, unit)
- `lab_samples` – barcode, type, collected at/by, status
- `lab_results` (+ versions) – value, unit, flag (normal/high/low/critical), entered by, verified by

### Radiology (advanced)
- `imaging_studies` – modality, accession number, PACS link
- `imaging_reports`

### Pharmacy and inventory
- `items` – drugs and supplies, generic name, form, strength, unit
- `stores` – main store, pharmacy, ward stock
- `stock_batches` – item, store, batch no, expiry, quantity, cost
- `stock_movements` – receive, issue, transfer, adjust, dispense, return (every change recorded)
- `suppliers`, `purchase_orders`, `purchase_order_items`
- `dispenses`, `dispense_items`

### Inpatient (advanced)
- `wards`, `rooms`, `beds` – with status
- `admissions` – encounter, bed, admitted/discharged at, reason
- `bed_transfers`
- `nursing_notes`, `medication_administrations`

### Surgery (advanced)
- `theatres`, `surgery_bookings`, `operation_notes`, `anesthesia_records`

### Billing
- `services` – billable catalog (consultation, tests, bed-day, procedures)
- `price_lists`, `price_list_items` – per payer, with effective dates
- `tax_rates`
- `payers` – type (cash, insurance, government, corporate, charity), coverage rules, co-pay
- `charges` – encounter, service, quantity, unit price, tax, payer share, patient share, source (lab order, dispense, bed-day…)
- `invoices`, `invoice_items`
- `payments` – method (cash, card, mobile money, bank), amount, receipt number
- `deposits`, `refunds`, `waivers` (with approval)
- `claims`, `claim_items` (enterprise)

### Notifications and jobs
- `notifications` – channel, recipient, template, status
- `notification_templates` – per locale

## 3. Key relationships

```
Patient 1──* Encounter 1──* Order 1──* OrderItem
                │              ├── LabSample ─* LabResult
                │              └── Prescription ── DispenseItem ── StockMovement
                ├──* VitalSigns / ClinicalNote / Diagnosis
                ├──0..1 Admission ── Bed
                └──* Charge ──* InvoiceItem ── Invoice ──* Payment
```

`encounters` is the hub: most clinical and financial records link to an encounter and, through it, to the patient.

## 4. Performance and scale

- Index every foreign key and common lookup (`patients.mrn`, identifiers, names with trigram index for fuzzy search).
- Partition `audit_logs` and `stock_movements` by month for large hospitals.
- Reports run against a read replica when one is configured.
