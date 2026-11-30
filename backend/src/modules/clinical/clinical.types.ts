import { PermissionKey } from "../../config/permissions.js";
import { LocationService, OrderCategory } from "../../generated/prisma/enums.js";

// One result field of a lab test, e.g. { code: "HGB", name: "Haemoglobin", unit: "g/dL", low: 12, high: 17 }.
export interface TestParameter {
  code: string;
  name: string;
  unit?: string | null;
  kind: "number" | "text" | "choice";
  // Reference range for numbers (either end may be missing).
  low?: number | null;
  high?: number | null;
  // Allowed answers for "choice", and which of them are abnormal (e.g. "Positive").
  options?: string[];
  abnormal?: string[];
}

export type ResultFlag = "low" | "high" | "abnormal";

// Flags values outside the reference range, and abnormal choices.
export const computeFlags = (parameters: TestParameter[], results: Record<string, string>) => {
  const flags: Record<string, ResultFlag> = {};
  for (const p of parameters) {
    const raw = results[p.code]?.trim();
    if (!raw) continue;
    if (p.kind === "number") {
      const value = Number(raw);
      if (Number.isNaN(value)) continue;
      if (p.low != null && value < p.low) flags[p.code] = "low";
      else if (p.high != null && value > p.high) flags[p.code] = "high";
    } else if (p.kind === "choice" && p.abnormal?.some((a) => a.toLowerCase() === raw.toLowerCase())) {
      flags[p.code] = "abnormal";
    }
  }
  return flags;
};

// Where each kind of test is done: the queue the patient joins there (first one the location offers).
export const PERFORM_SERVICES: Record<OrderCategory, LocationService[]> = {
  laboratory: ["sample_collection", "laboratory"],
  imaging: ["radiology"],
};

// Privileges per step, by category.
export const DIAGNOSTIC_PERMISSIONS: Record<
  OrderCategory,
  { worklist: PermissionKey; collect: PermissionKey; result: PermissionKey; verify: PermissionKey; catalog: PermissionKey }
> = {
  laboratory: {
    worklist: "lab.worklist.read",
    collect: "lab.samples.collect",
    result: "lab.results.enter",
    verify: "lab.results.verify",
    catalog: "lab.catalog.manage",
  },
  imaging: {
    worklist: "radiology.worklist.read",
    collect: "radiology.studies.perform",
    result: "radiology.reports.write",
    verify: "radiology.reports.verify",
    catalog: "radiology.catalog.manage",
  },
};

// Hospital setting: whether cash patients pay for tests before they are done. Emergencies and
// insurance / credit / free patients are never held.
export interface OrderPaymentSettings {
  laboratory: boolean;
  imaging: boolean;
}

export const DEFAULT_ORDER_PAYMENT: OrderPaymentSettings = { laboratory: true, imaging: true };

export const orderPaymentKey = (facilityId: string) => `billing.orders.payBefore:${facilityId}`;
