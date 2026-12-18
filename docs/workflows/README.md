# Workflows

Each workflow below is the default. Hospitals can switch optional steps on or off in settings (for example, "payment before consultation" or "lab results require second verification").

## 0. Signing in and choosing a location

```
Sign in → forced password change (first time) → where may this user work?
  none  → back-office user, no location (e.g. administrator, accountant)
  one   → selected automatically
  more  → "Where are you working?" picker
```

- Privileges come from roles and are the same everywhere; the location only decides what the user sees (queues, worklists, stock, printers) and is stamped on every record and audit entry.
- Users switch location from the top bar; the choice survives token refreshes.
- Routes whose work belongs to a place use the `requireLocation` middleware.

## 1. Outpatient visit (core)

```
Appointment or walk-in
  → Registration: find or create patient, select payer, create encounter, queue ticket
  → [Optional] Payment: consultation fee (cash-first hospitals)
  → Triage: vital signs, triage category, queue priority
  → Consultation: history, examination, diagnoses, orders, prescriptions
  → Orders fulfilled: lab / radiology / pharmacy
  → Review results, final diagnosis, follow-up appointment
  → Billing: invoice settled or sent to payer
  → Encounter closed
```

Encounter status: `registered → triaged → in_consultation → awaiting_results → completed` (or `cancelled`).

## 2. Consultation, laboratory and imaging (implemented)

```
Doctor starts the patient from the queue → consultation screen (/consultation/:visitId?entry=…)
  → Note (SOAP): complaints & history, examination, assessment, plan — one note per doctor per visit
  → Diagnoses: ICD-10 search (starter list seeded; full list via POST /diagnosis-codes/import) or free text;
    provisional / confirmed; one main (primary) diagnosis
  → Order lab tests / X-ray / ultrasound (POST /visits/:id/orders)
      • each test is charged at its own price (test ↔ billable service LAB-<code> / IMG-<code>)
      • patient joins the queue of the lab (sample_collection or laboratory) / radiology location
      • cash patients wait for payment if the hospital says so (Setting billing.orders.payBefore:<facility>);
        emergency visits, patients triaged emergency / urgent, insurance, credit and free patients never wait
      • "patient goes now" finishes the doctor's queue step
  → Lab / radiology worklist (/worklist/laboratory, /worklist/imaging)
      sample taken / study done → results or report entered (numbers flagged low/high, abnormal choices flagged)
      → verified and released (or entered and released in one step by someone with the verify privilege)
  → When every test of the order is released: the patient returns to the ordering doctor's location,
    assigned to that doctor, note "Results ready" — no new fees
  → Doctor reviews results, finishes: send on, or close the visit
```

Order item status: `ordered → collected → resulted → verified` (or `cancelled`: an unpaid fee is cancelled with it;
a paid one stays for a refund). Clinicians see results only once verified.

## 3. Pharmacy

```
Prescription created
  → Allergy and interaction checks at the time of prescribing
  → Pharmacist reviews the prescription
  → Charge created, payment if required
  → Dispense: stock taken from batches with the earliest expiry first
  → Patient counselled, dispense recorded
```

Stock is only changed through `stock_movements`, so every quantity can be traced.

## 4. Billing

- Every module creates **charges** when a service happens (consultation, test, dispense, bed-day, procedure).
- The price comes from the payer's price list; the charge is split into payer share and patient share.
- The cashier collects the patient share (cash, card, mobile money, bank transfer) and prints a receipt.
- Discounts, waivers and refunds need a permission and are audited.
- Payer shares are grouped into claims (enterprise module).

## 5. Inpatient (advanced)

```
Admission order from OPD or ER
  → Bed assigned (bed status: available → occupied)
  → Deposit collected (if configured)
  → Daily: nursing notes, vital signs, medication administration, doctor rounds
  → Transfers between wards/beds
  → Automatic bed-day charges
  → Discharge: discharge summary, medicines to take home, final bill
  → Bed status → cleaning → available
```

## 6. Emergency (advanced)

- Fast registration: an unknown patient gets a temporary record, merged later with the real identity.
- Triage first; registration and payment can happen after treatment.
- ER board shows patients by triage category and waiting time.

## 7. System workflows

**Installation**
```
Run install script → containers start → open browser → setup wizard:
hospital details → locale (language, time zone, currency, calendar) → admin account
→ upload license → choose modules → departments → price list → done
```

**Update**
```
Admin clicks "Check for update" or runs update script
  → Verify support period
  → Automatic backup
  → Pull new version, run migrations
  → Health check → success, or automatic rollback
```

**Backup and restore**
- Scheduled daily backup, retention configured by admin.
- Backup status and last verified restore shown on the admin dashboard.
- Restore from the admin tool or command line.

**Patient record access**
- Normal access is limited by role and department.
- "Break-the-glass" allows emergency access to any record with a reason; it is always audited and reported to administrators.
