import { z } from "zod";

export const admitPatientSchema = z.object({
  visitId: z.uuid(),
  bedId: z.uuid().optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type AdmitPatientInput = z.infer<typeof admitPatientSchema>;

export const transferPatientSchema = z.object({
  bedId: z.uuid(),
  notes: z.string().trim().max(2000).optional(),
});
export type TransferPatientInput = z.infer<typeof transferPatientSchema>;

export const dischargePatientSchema = z.object({
  notes: z.string().trim().max(2000).optional(),
});
export type DischargePatientInput = z.infer<typeof dischargePatientSchema>;

// "occupied" is not settable by hand: a bed becomes occupied only by admitting or transferring a patient.
export const updateBedStatusSchema = z.object({
  status: z.enum(["available", "cleaning", "maintenance"]),
});
export type UpdateBedStatusInput = z.infer<typeof updateBedStatusSchema>;
