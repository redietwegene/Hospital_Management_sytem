import { z } from "zod";
import { BillableCategory, LocationService, PaymentMethod, PaymentMode } from "../../generated/prisma/enums.js";

const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,30}$/, "Use letters, numbers, dashes or underscores");

// Prices are sent in the currency's minor unit (e.g. cents), as whole numbers.
const priceMinor = z.number().int().min(0).max(1_000_000_000);

export const listServicesQuerySchema = z.object({
  facilityId: z.uuid().optional(),
  includeInactive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .default(false),
});

export const createServiceSchema = z.object({
  facilityId: z.uuid().optional(),
  code,
  name: z.string().trim().min(2).max(120),
  category: z.enum(BillableCategory),
  priceMinor,
});

export const updateServiceSchema = z.object({
  code: code.optional(),
  name: z.string().trim().min(2).max(120).optional(),
  category: z.enum(BillableCategory).optional(),
  priceMinor: priceMinor.optional(),
  isActive: z.boolean().optional(),
});

export const createRuleSchema = z.object({
  facilityId: z.uuid().optional(),
  service: z.enum(LocationService),
  locationId: z.uuid().nullable().optional(),
  billableServiceId: z.uuid(),
  payBefore: z.boolean().default(true),
  oncePerVisit: z.boolean().default(true),
});

export const updateRuleSchema = z.object({
  payBefore: z.boolean().optional(),
  oncePerVisit: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const listRulesQuerySchema = z.object({ facilityId: z.uuid().optional() });

export const unpaidQuerySchema = z.object({ q: z.string().trim().max(100).optional() });

export const paymentSchema = z.object({
  visitId: z.uuid(),
  chargeIds: z.array(z.uuid()).min(1).max(100),
  method: z.enum(PaymentMethod),
  reference: z.string().trim().max(100).optional(),
  // Cash handed over, to work out change.
  tenderedMinor: z.number().int().min(0).optional(),
});

export const waiveSchema = z.object({ reason: z.string().trim().min(3).max(300) });

// Gives back the money for some items of one payment.
export const refundSchema = z.object({
  chargeIds: z.array(z.uuid()).min(1).max(100),
  method: z.enum(PaymentMethod),
  reason: z.string().trim().min(3).max(300),
});
export type RefundInput = z.infer<typeof refundSchema>;

export const listInvoicesQuerySchema = z.object({
  payer: z.enum(PaymentMode).optional(),
  status: z.enum(["issued", "void"]).optional(),
  // Only issued invoices with something still unpaid.
  outstanding: z.stringbool().default(false),
});
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;

export const voidInvoiceSchema = z.object({ reason: z.string().trim().min(3).max(300) });

export const paymentModeSchema = z.object({ paymentMode: z.enum(PaymentMode) });

export const recentPaymentsQuerySchema = z.object({ mine: z.enum(["true", "false"]).transform((v) => v === "true").default(false) });

export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type CreateRuleInput = z.infer<typeof createRuleSchema>;
export type UpdateRuleInput = z.infer<typeof updateRuleSchema>;
export type ListRulesQuery = z.infer<typeof listRulesQuerySchema>;
export type UnpaidQuery = z.infer<typeof unpaidQuerySchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
export type WaiveInput = z.infer<typeof waiveSchema>;
export type PaymentModeInput = z.infer<typeof paymentModeSchema>;
export type RecentPaymentsQuery = z.infer<typeof recentPaymentsQuerySchema>;
