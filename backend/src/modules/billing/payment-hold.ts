import { PaymentMode, TriageCategory, VisitType } from "../../generated/prisma/client.js";

interface HoldVisit {
  type: VisitType;
  paymentMode: PaymentMode;
  triageCategory: TriageCategory | null;
}

// Triaged as needing care now: treated first, the fees stay on the bill.
export const isTreatedFirst = (category: TriageCategory | null) => category === "emergency" || category === "urgent";

// Whether pay-before fees may hold this visit at all. The single rule for queue steps, lab and imaging:
// only cash patients wait, and never in an emergency or when triaged emergency / urgent.
export const canHoldForPayment = (visit: HoldVisit) =>
  visit.paymentMode === "cash" && visit.type !== "emergency" && !isTreatedFirst(visit.triageCategory);
