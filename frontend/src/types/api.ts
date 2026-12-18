// Shapes returned by the HMS API (see docs/api).

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export interface ApiErrorDetail {
  field?: string;
  code: string;
  message?: string;
}

export interface AuthUserRole {
  id: string;
  name: string;
}

export interface AuthUser {
  id: string;
  username: string;
  givenName: string;
  familyName: string;
  email: string | null;
  locale: string | null;
  mustChangePassword: boolean;
  roles: AuthUserRole[];
  permissions: string[];
}

export type LocationService =
  | "registration"
  | "triage"
  | "consultation"
  | "emergency"
  | "sample_collection"
  | "laboratory"
  | "radiology"
  | "pharmacy"
  | "cashier"
  | "inpatient"
  | "theatre"
  | "store";

// The location a user is signed in at.
export interface SessionLocation {
  id: string;
  code: string;
  name: string;
  services: LocationService[];
  facility: {
    id: string;
    code: string;
    name: string;
    timeZone: string;
    locale: string;
    currency: string;
    calendar: string;
  };
}

export interface Session {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
  location: SessionLocation | null;
  locations: SessionLocation[];
}

export interface Facility {
  id: string;
  code: string;
  name: string;
  timeZone: string;
  locale: string;
  currency: string;
  calendar: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
}

export interface Location {
  id: string;
  facilityId: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
  isLoginLocation: boolean;
  services: LocationService[];
  specialtyId: string | null;
  specialty: { id: string; name: string } | null;
  isActive: boolean;
}

export type UserStatus = "active" | "inactive" | "locked";

export type Profession =
  | "doctor"
  | "health_officer"
  | "nurse"
  | "midwife"
  | "anesthetist"
  | "pharmacist"
  | "lab_technologist"
  | "radiographer"
  | "dentist"
  | "physiotherapist"
  | "nutritionist"
  | "psychologist"
  | "other";

export interface Specialty {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  staffCount?: number;
}

export interface StaffUser {
  id: string;
  username: string;
  email: string | null;
  givenName: string;
  familyName: string;
  title: string | null;
  phone: string | null;
  locale: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  allLocations: boolean;
  profession: Profession | null;
  specialty: { id: string; name: string } | null;
  licenseNumber: string | null;
  qualification: string | null;
  // Privileges given to this person on top of their roles.
  extraPermissions: string[];
  // Everything the person can do: roles + extra privileges.
  effectivePermissions: string[];
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: { id: string; name: string }[];
  locations: { id: string; code: string; name: string; facilityId: string; isLoginLocation: boolean }[];
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleInput {
  name: string;
  description: string | null;
  permissions: string[];
}

export interface Permission {
  key: string;
  description: string;
  sensitive: boolean;
}

export interface PermissionModule {
  key: string;
  label: string;
  permissions: Permission[];
}

export interface RoleTemplate {
  key: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface AuditActor {
  id: string;
  username: string;
  givenName: string;
  familyName: string;
}

export interface AuditLog {
  id: string;
  occurredAt: string;
  actorId: string | null;
  actor: AuditActor | null;
  action: string;
  entityType: string;
  entityId: string | null;
  patientId: string | null;
  before: unknown;
  after: unknown;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
}

// ─── Patients ───

export type Sex = "female" | "male" | "other" | "unknown";

export interface PatientSummary {
  id: string;
  mrn: string;
  givenName: string;
  middleName: string | null;
  familyName: string;
  sex: Sex;
  birthDate: string | null;
  birthDateEstimated: boolean;
  ageYears: number | null;
  phone: string;
  // Temporary emergency record: name/phone still to be completed.
  isUnknown: boolean;
}

export interface IdentifierType {
  id: string;
  code: string;
  name: string;
  pattern: string | null;
}

export interface PatientDetail extends PatientSummary {
  email: string | null;
  addressLine: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  occupation: string | null;
  smsOptOut: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  identifiers: { id: string; typeId: string; type: { id: string; code: string; name: string }; value: string }[];
  contacts: { id: string; name: string; relationship: string | null; phone: string | null }[];
}

export interface DuplicateMatch {
  patient: PatientSummary;
  reasons: string[];
}

// ─── Visits, queues, triage ───

export type VisitType = "outpatient" | "emergency" | "inpatient";
export type VisitStatus = "active" | "completed" | "cancelled";
export type TriageCategory = "emergency" | "urgent" | "standard" | "non_urgent";
export type QueueStatus = "waiting" | "called" | "in_progress" | "completed" | "cancelled";

export interface QueueItem {
  id: string;
  visitId: string;
  locationId: string;
  service: LocationService;
  priority: TriageCategory | null;
  status: QueueStatus;
  note: string | null;
  enteredAt: string;
  calledAt: string | null;
  startedAt: string | null;
  patient: PatientSummary;
  visit: { id: string; type: VisitType; status: VisitStatus; triageCategory: TriageCategory | null; startedAt: string };
  fromLocation: { id: string; name: string } | null;
  // Held until a pay-before charge is paid at the cashier.
  awaitingPayment: boolean;
  // Waiting in the shared queue of a group (e.g. "OPD") that contains this room.
  shared: boolean;
  sharedQueueName: string | null;
  specialty: { id: string; name: string } | null;
  assignedTo: { id: string; title: string | null; givenName: string; familyName: string } | null;
}

export interface VitalSigns {
  id: string;
  recordedAt: string;
  temperatureC: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  systolic: number | null;
  diastolic: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
  painScore: number | null;
  bmi?: number | null;
}

export interface TriageAssessment {
  id: string;
  category: TriageCategory;
  chiefComplaint: string | null;
  notes: string | null;
  assessedAt: string;
  vitalSigns: VitalSigns | null;
}

export interface VisitDetail {
  id: string;
  type: VisitType;
  status: VisitStatus;
  triageCategory: TriageCategory | null;
  startedAt: string;
  endedAt: string | null;
  patient: PatientSummary;
  checkInLocation: { id: string; name: string } | null;
  queueEntries: {
    id: string;
    service: LocationService;
    status: QueueStatus;
    priority: TriageCategory | null;
    note: string | null;
    cancelReason: string | null;
    enteredAt: string;
    completedAt: string | null;
    location: { id: string; name: string };
  }[];
  triageAssessments: TriageAssessment[];
}

export interface PatientVisit {
  id: string;
  type: VisitType;
  status: VisitStatus;
  triageCategory: TriageCategory | null;
  startedAt: string;
  endedAt: string | null;
  checkInLocation: { id: string; name: string } | null;
  queueEntries: { id: string; service: LocationService; status: QueueStatus; awaitingPayment: boolean; enteredAt: string; location: { id: string; name: string } }[];
}

export interface Destination {
  locationId: string;
  service: LocationService;
  note?: string;
  specialtyId?: string | null;
  assignedToId?: string | null;
}

export interface DestinationClinician {
  id: string;
  title: string | null;
  givenName: string;
  familyName: string;
  profession: Profession | null;
  specialty: { id: string; name: string } | null;
  // Used the app at this place (or a room inside it) in the last 30 minutes.
  onDuty: boolean;
}

export interface DestinationLocation {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  services: LocationService[];
  specialty: { id: string; name: string } | null;
  waiting: Partial<Record<LocationService, number>>;
  clinicians: DestinationClinician[];
}

export interface Destinations {
  // Best first: by needed specialty, otherwise the location's routes for the patient's age;
  // least busy first within either.
  suggestions: { locationId: string; locationName: string; service: LocationService; waiting: number; reason: "specialty" | "route" }[];
  locations: DestinationLocation[];
}
