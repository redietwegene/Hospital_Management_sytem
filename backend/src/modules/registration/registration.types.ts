import { PermissionKey } from "../../config/permissions.js";
import { LocationService, QueueStatus, TriageCategory } from "../../generated/prisma/enums.js";
import { AuthUser } from "../auth/auth.types.js";

// The privilege that lets a user serve patients in a queue for each service.
// Anyone with registration.queue.manage may also manage every queue.
export const SERVICE_PERMISSIONS: Record<LocationService, PermissionKey> = {
  registration: "registration.check_in",
  triage: "triage.record",
  consultation: "encounters.manage",
  emergency: "triage.record",
  sample_collection: "lab.samples.collect",
  laboratory: "lab.samples.receive",
  radiology: "radiology.studies.perform",
  pharmacy: "pharmacy.dispense",
  cashier: "billing.payments.collect",
  inpatient: "inpatient.admit",
  theatre: "surgery.notes.write",
  store: "inventory.issue",
};

export const canServe = (user: AuthUser, service: LocationService) =>
  user.permissions.includes(SERVICE_PERMISSIONS[service]) || user.permissions.includes("registration.queue.manage");

// Queue order: most urgent first, then longest waiting. Untriaged patients rank as "standard".
const PRIORITY_RANK: Record<TriageCategory, number> = { emergency: 0, urgent: 1, standard: 2, non_urgent: 3 };
export const priorityRank = (priority: TriageCategory | null) => (priority ? PRIORITY_RANK[priority] : 2);

export const OPEN_QUEUE_STATUSES: QueueStatus[] = ["waiting", "called", "in_progress"];
