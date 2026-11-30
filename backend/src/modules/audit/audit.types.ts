export interface AuditEntry {
  // Dotted verb, e.g. "user.created", "auth.login.failed", "patient.record.viewed"
  action: string;
  entityType: string;
  entityId?: string | null;
  patientId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
  // Defaults to the authenticated user of the current request.
  actorId?: string | null;
  // Defaults to the location the current request is signed in at.
  locationId?: string | null;
}
