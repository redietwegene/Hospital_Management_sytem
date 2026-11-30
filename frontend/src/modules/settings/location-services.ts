import type { LocationService } from "../../types/api";

// Display labels for what happens at a location, in the order shown in forms.
export const LOCATION_SERVICES: { key: LocationService; label: string }[] = [
  { key: "registration", label: "Registration" },
  { key: "triage", label: "Triage" },
  { key: "consultation", label: "Consultation" },
  { key: "emergency", label: "Emergency" },
  { key: "sample_collection", label: "Sample collection" },
  { key: "laboratory", label: "Laboratory" },
  { key: "radiology", label: "Radiology" },
  { key: "pharmacy", label: "Pharmacy" },
  { key: "cashier", label: "Cashier" },
  { key: "inpatient", label: "Inpatient ward" },
  { key: "theatre", label: "Theatre" },
  { key: "store", label: "Store" },
];

const labels = new Map(LOCATION_SERVICES.map((s) => [s.key, s.label]));

export const serviceLabel = (service: LocationService) => labels.get(service) ?? service;
