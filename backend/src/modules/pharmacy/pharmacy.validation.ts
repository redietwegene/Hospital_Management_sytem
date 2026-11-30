import { z } from "zod";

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
