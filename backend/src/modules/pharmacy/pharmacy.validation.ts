import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);

export const listMedicationsQuerySchema = z.object({ includeInactive: z.stringbool().default(false) });
export type ListMedicationsQuery = z.infer<typeof listMedicationsQuerySchema>;

export const createMedicationSchema = z.object({
  // Short code printed on labels and used in searches, e.g. PCM-500.
  code: z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9._-]+$/, "Letters, digits, dot, dash or underscore only").transform((v) => v.toUpperCase()),
  name: text(150),
  genericName: z.string().trim().max(150).nullable().optional(),
  form: text(50),
  strength: text(50),
  // Low-stock warning below this many units (optional).
  reorderLevel: z.number().int().nonnegative().max(1_000_000).nullable().optional(),
});
export type CreateMedicationInput = z.infer<typeof createMedicationSchema>;

export const updateMedicationSchema = createMedicationSchema.omit({ code: true }).partial().extend({ isActive: z.boolean().optional() });
export type UpdateMedicationInput = z.infer<typeof updateMedicationSchema>;

export const visitIdParamSchema = z.object({ visitId: z.uuid() });
export const patientIdParamSchema = z.object({ patientId: z.uuid() });

export const createMedicationOrderSchema = z.object({
  visitId: z.uuid(),
  medicationId: z.uuid(),
  dosage: z.string().trim().min(1).max(100),
  route: z.string().trim().min(1).max(50),
  frequency: z.string().trim().min(1).max(50),
  durationDays: z.number().int().positive().max(365).optional(),
  instructions: z.string().trim().max(1000).optional(),
});
export type CreateMedicationOrderInput = z.infer<typeof createMedicationOrderSchema>;

export const administerMedicationSchema = z.object({
  orderId: z.uuid(),
  scheduledTime: z.coerce.date(),
  status: z.enum(["given", "missed", "refused"]),
  notes: z.string().trim().max(1000).optional(),
});
export type AdministerMedicationInput = z.infer<typeof administerMedicationSchema>;

export const addInventorySchema = z.object({
  medicationId: z.uuid(),
  batchNumber: z.string().trim().min(1).max(100),
  expiryDate: z.coerce.date(),
  quantity: z.number().int().positive(),
  unitCostMinor: z.number().int().nonnegative().optional(),
});
export type AddInventoryInput = z.infer<typeof addInventorySchema>;

export const dispenseMedicationSchema = z.object({
  patientId: z.uuid(),
  medicationId: z.uuid(),
  orderId: z.uuid().optional(),
  quantity: z.number().int().positive(),
  // Dispensing usually fills the whole prescription; send false for a partial supply.
  completeOrder: z.boolean().default(true),
});
export type DispenseMedicationInput = z.infer<typeof dispenseMedicationSchema>;
