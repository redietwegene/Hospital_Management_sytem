import type { LocationService } from "../../types/api";

// Same rule as the server: the privilege needed to serve patients in a queue for each service.
// registration.queue.manage allows managing every queue.
export const SERVICE_PERMISSIONS: Record<LocationService, string> = {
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

export const canServe = (can: (...p: string[]) => boolean, service: LocationService) =>
  can(SERVICE_PERMISSIONS[service]) || can("registration.queue.manage");
