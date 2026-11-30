// Catalog of every privilege the application checks — the same idea as OpenMRS `privilege`.
// Roles are built by each hospital from these keys (see role-templates.ts for starting points);
// the seed syncs them into the database.
// Rules: add keys when a module is implemented, never rename or delete a released key.

export const PERMISSION_MODULES = [
  { key: "patients", label: "Patients" },
  { key: "registration", label: "Registration & queues" },
  { key: "appointments", label: "Appointments" },
  { key: "triage", label: "Triage & vital signs" },
  { key: "encounters", label: "Visits" },
  { key: "clinical", label: "Clinical care" },
  { key: "laboratory", label: "Laboratory" },
  { key: "radiology", label: "Radiology" },
  { key: "pharmacy", label: "Pharmacy" },
  { key: "inventory", label: "Inventory & stores" },
  { key: "billing", label: "Billing & payments" },
  { key: "inpatient", label: "Inpatient & wards" },
  { key: "surgery", label: "Surgery & theatre" },
  { key: "emergency", label: "Emergency" },
  { key: "ambulance", label: "Ambulance" },
  { key: "referrals", label: "Referrals" },
  { key: "reports", label: "Reports" },
  { key: "users", label: "Staff accounts & roles" },
  { key: "hr", label: "Human resources" },
  { key: "audit", label: "Audit" },
  { key: "settings", label: "System settings" },
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number]["key"];

interface PermissionDefinition {
  module: PermissionModule;
  description: string;
  // Grants access to data or actions that need extra care (shown highlighted in the role editor).
  sensitive?: boolean;
}

export const PERMISSIONS = {
  // Patients
  "patients.read": { module: "patients", description: "Search patients and view demographics" },
  "patients.create": { module: "patients", description: "Register new patients" },
  "patients.update": { module: "patients", description: "Edit patient demographics, contacts and identifiers" },
  "patients.merge": { module: "patients", description: "Merge duplicate patient records", sensitive: true },
  "patients.emergency_access": {
    module: "patients",
    description: "Emergency (break-the-glass) access to any patient record",
    sensitive: true,
  },

  // Registration
  "registration.check_in": { module: "registration", description: "Check patients in and create visits" },
  "registration.queue.manage": { module: "registration", description: "Manage waiting queues and call patients" },

  // Appointments
  "appointments.read": { module: "appointments", description: "View appointments and schedules" },
  "appointments.manage": { module: "appointments", description: "Book, reschedule and cancel appointments" },
  "appointments.schedules.manage": { module: "appointments", description: "Set up clinician schedules and slots" },

  // Triage
  "triage.read": { module: "triage", description: "View vital signs and triage assessments" },
  "triage.record": { module: "triage", description: "Record vital signs and triage category" },

  // Visits
  "encounters.read": { module: "encounters", description: "View visits and their status" },
  "encounters.manage": { module: "encounters", description: "Start, assign and close visits" },
  "encounters.reopen": { module: "encounters", description: "Reopen closed visits", sensitive: true },

  // Clinical
  "clinical.read": { module: "clinical", description: "View the clinical record: notes, diagnoses, orders and results" },
  "clinical.notes.write": { module: "clinical", description: "Write and amend clinical notes" },
  "clinical.diagnoses.write": { module: "clinical", description: "Record diagnoses" },
  "clinical.allergies.write": { module: "clinical", description: "Record allergies and chronic conditions" },
  "clinical.orders.create": { module: "clinical", description: "Order lab tests, imaging and procedures" },
  "clinical.orders.cancel": { module: "clinical", description: "Cancel orders" },
  "clinical.prescriptions.create": { module: "clinical", description: "Prescribe medication" },

  // Laboratory
  "lab.worklist.read": { module: "laboratory", description: "View the laboratory worklist" },
  "lab.samples.collect": { module: "laboratory", description: "Collect samples and print labels" },
  "lab.samples.receive": { module: "laboratory", description: "Receive or reject samples in the lab" },
  "lab.results.enter": { module: "laboratory", description: "Enter lab results" },
  "lab.results.verify": { module: "laboratory", description: "Verify and release lab results", sensitive: true },
  "lab.catalog.manage": { module: "laboratory", description: "Manage lab tests, panels and reference ranges" },

  // Radiology
  "radiology.worklist.read": { module: "radiology", description: "View the imaging worklist" },
  "radiology.studies.perform": { module: "radiology", description: "Perform imaging studies" },
  "radiology.reports.write": { module: "radiology", description: "Write imaging reports" },
  "radiology.reports.verify": { module: "radiology", description: "Verify and release imaging reports", sensitive: true },
  "radiology.catalog.manage": { module: "radiology", description: "Manage imaging procedures" },

  // Pharmacy
  "pharmacy.prescriptions.read": { module: "pharmacy", description: "View prescriptions waiting for dispensing" },
  "pharmacy.dispense": { module: "pharmacy", description: "Dispense medication" },
  "pharmacy.returns": { module: "pharmacy", description: "Accept returned medication" },
  "pharmacy.formulary.manage": { module: "pharmacy", description: "Manage the drug formulary" },

  // Inventory
  "inventory.read": { module: "inventory", description: "View stock levels and movements" },
  "inventory.receive": { module: "inventory", description: "Receive stock from suppliers" },
  "inventory.issue": { module: "inventory", description: "Issue and transfer stock between stores" },
  "inventory.adjust": { module: "inventory", description: "Adjust stock (count corrections, expiry, damage)", sensitive: true },
  "inventory.purchase_orders.manage": { module: "inventory", description: "Create and approve purchase orders" },
  "inventory.items.manage": { module: "inventory", description: "Manage items, stores and suppliers" },

  // Billing
  "billing.read": { module: "billing", description: "View charges, invoices and payments" },
  "billing.charges.create": { module: "billing", description: "Add charges to a patient bill" },
  "billing.payments.collect": { module: "billing", description: "Collect payments and issue receipts" },
  "billing.discounts.approve": { module: "billing", description: "Approve discounts and waivers", sensitive: true },
  "billing.refunds.approve": { module: "billing", description: "Approve refunds", sensitive: true },
  "billing.invoices.void": { module: "billing", description: "Void invoices and receipts", sensitive: true },
  "billing.price_lists.manage": { module: "billing", description: "Manage services and price lists" },
  "billing.payers.manage": { module: "billing", description: "Manage insurers, schemes and other payers" },
  "billing.claims.manage": { module: "billing", description: "Prepare and submit insurance claims" },

  // Inpatient
  "inpatient.read": { module: "inpatient", description: "View wards, beds and admitted patients" },
  "inpatient.admit": { module: "inpatient", description: "Admit patients and assign beds" },
  "inpatient.transfer": { module: "inpatient", description: "Transfer patients between wards and beds" },
  "inpatient.discharge": { module: "inpatient", description: "Discharge patients" },
  "inpatient.nursing_notes.write": { module: "inpatient", description: "Write nursing notes and care plans" },
  "inpatient.medication.administer": { module: "inpatient", description: "Record medication administration" },
  "inpatient.beds.manage": { module: "inpatient", description: "Set up wards, rooms and beds" },

  // Surgery
  "surgery.read": { module: "surgery", description: "View the theatre schedule and operation records" },
  "surgery.schedule": { module: "surgery", description: "Book and schedule operations" },
  "surgery.notes.write": { module: "surgery", description: "Write operation notes and checklists" },
  "surgery.anesthesia.write": { module: "surgery", description: "Record anesthesia" },
  "surgery.theatres.manage": { module: "surgery", description: "Set up theatres" },

  // Emergency
  "emergency.board.read": { module: "emergency", description: "View the emergency department board" },
  "emergency.register": { module: "emergency", description: "Quick-register emergency and unknown patients" },

  // Ambulance
  "ambulance.read": { module: "ambulance", description: "View ambulances and dispatches" },
  "ambulance.dispatch": { module: "ambulance", description: "Dispatch ambulances and update trip status" },
  "ambulance.fleet.manage": { module: "ambulance", description: "Add and set up ambulances" },

  // Referrals
  "referrals.read": { module: "referrals", description: "View referrals" },
  "referrals.create": { module: "referrals", description: "Create internal and external referrals" },
  "referrals.respond": { module: "referrals", description: "Accept or decline incoming referrals" },

  // Reports
  "reports.clinical": { module: "reports", description: "Run clinical and morbidity reports" },
  "reports.operational": { module: "reports", description: "Run operational reports (attendance, workload, stock)" },
  "reports.financial": { module: "reports", description: "Run financial reports", sensitive: true },
  "reports.export": { module: "reports", description: "Export report data" },

  // Staff accounts & roles
  "users.read": { module: "users", description: "View staff accounts" },
  "users.create": { module: "users", description: "Create staff accounts" },
  "users.update": { module: "users", description: "Edit staff accounts, status and roles", sensitive: true },
  "users.reset_password": { module: "users", description: "Reset another user's password", sensitive: true },
  "roles.read": { module: "users", description: "View roles and privileges" },
  "roles.manage": { module: "users", description: "Create, edit and delete roles", sensitive: true },

  // Human resources
  "hr.shifts.read": { module: "hr", description: "View the staff duty roster" },
  "hr.shifts.manage": { module: "hr", description: "Assign staff to shifts" },
  "hr.payroll.read": { module: "hr", description: "View salaries and payroll records", sensitive: true },
  "hr.payroll.manage": { module: "hr", description: "Create payroll records", sensitive: true },

  // Audit
  "audit.read": { module: "audit", description: "View the audit log", sensitive: true },

  // Settings
  "settings.read": { module: "settings", description: "View system settings" },
  "settings.manage": { module: "settings", description: "Change system settings, facilities and departments", sensitive: true },
} as const satisfies Record<string, PermissionDefinition>;

export type PermissionKey = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export const isPermissionKey = (key: string): key is PermissionKey => key in PERMISSIONS;

// Name of the built-in role that always holds every permission.
export const ADMINISTRATOR_ROLE = "Administrator";
