import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullable().optional();

export const supplierSchema = z.object({
  name: text(150).min(1),
  contactPerson: optionalText(100),
  phone: optionalText(40),
  email: z.email().max(150).nullable().optional().or(z.literal("").transform(() => null)),
  address: optionalText(300),
  notes: optionalText(1000),
});
export type SupplierInput = z.infer<typeof supplierSchema>;
export const updateSupplierSchema = supplierSchema.partial().extend({ isActive: z.boolean().optional() });
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

const PO_STATUSES = ["draft", "ordered", "partially_received", "received", "closed", "cancelled"] as const;
export const listPurchaseOrdersQuerySchema = z.object({ status: z.enum(PO_STATUSES).optional() });
export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

const lineSchema = z.object({
  medicationId: z.uuid(),
  quantityOrdered: z.number().int().positive().max(1_000_000),
  // Billing staff only (purchase prices are money).
  unitCostMinor: z.number().int().nonnegative().nullable().optional(),
});
const linesSchema = z
  .array(lineSchema)
  .min(1)
  .max(200)
  .refine((lines) => new Set(lines.map((l) => l.medicationId)).size === lines.length, "Each medicine can only be on one line");

export const createPurchaseOrderSchema = z.object({
  supplierId: z.uuid(),
  expectedDate: z.coerce.date().nullable().optional(),
  notes: optionalText(1000),
  lines: linesSchema,
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export const updatePurchaseOrderSchema = createPurchaseOrderSchema.partial();
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const receivePurchaseOrderSchema = z.object({
  lines: z
    .array(
      z.object({
        lineId: z.uuid(),
        quantity: z.number().int().positive(),
        batchNumber: text(100).min(1),
        expiryDate: z.coerce.date(),
        unitCostMinor: z.number().int().nonnegative().nullable().optional(),
      }),
    )
    .min(1)
    .max(200),
});
export type ReceivePurchaseOrderInput = z.infer<typeof receivePurchaseOrderSchema>;

export const reasonSchema = z.object({ reason: text(300).min(3) });

export const adjustStockSchema = z.object({
  // The quantity actually on the shelf now.
  newQuantity: z.number().int().nonnegative(),
  reason: z.enum(["count_correction", "expired", "damaged", "lost", "other"]),
  note: optionalText(300),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const movementsQuerySchema = z.object({
  medicationId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export type MovementsQuery = z.infer<typeof movementsQuerySchema>;
