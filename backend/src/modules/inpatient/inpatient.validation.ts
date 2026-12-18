import { z } from "zod";

export const createWardSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional(),
});
export type CreateWardInput = z.infer<typeof createWardSchema>;

export const updateWardSchema = createWardSchema.partial().extend({ isActive: z.boolean().optional() });
export type UpdateWardInput = z.infer<typeof updateWardSchema>;

const bedCode = z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9 ._-]+$/, "Letters, digits, space, dot, dash or underscore only");

// Several beds at once, e.g. B1 … B12 (the screen expands ranges before sending).
export const addBedsSchema = z.object({
  codes: z
    .array(bedCode)
    .min(1)
    .max(100)
    .refine((codes) => new Set(codes.map((c) => c.toUpperCase())).size === codes.length, "The same bed code is listed twice"),
});
export type AddBedsInput = z.infer<typeof addBedsSchema>;

export const updateBedSchema = z.object({ code: bedCode.optional(), isActive: z.boolean().optional() });
export type UpdateBedInput = z.infer<typeof updateBedSchema>;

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
