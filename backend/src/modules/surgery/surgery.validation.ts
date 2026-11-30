import { z } from "zod";

export const createTheatreSchema = z.object({ name: z.string().trim().min(1).max(100) });
export type CreateTheatreInput = z.infer<typeof createTheatreSchema>;

export const scheduleSurgerySchema = z.object({
  visitId: z.uuid(),
  theatreId: z.uuid(),
  primarySurgeonId: z.uuid().optional(),
  anesthesiologistId: z.uuid().optional(),
  scheduledTime: z.coerce.date(),
  preOpDiagnosis: z.string().trim().max(2000).optional(),
  operationPerformed: z.string().trim().max(2000).optional(),
});
export type ScheduleSurgeryInput = z.infer<typeof scheduleSurgerySchema>;

export const updateSurgeryStatusSchema = z.object({
  status: z.enum(["in_progress", "recovery", "completed", "cancelled"]),
  postOpDiagnosis: z.string().trim().max(2000).optional(),
  surgeonNotes: z.string().trim().max(20000).optional(),
  anesthesiaNotes: z.string().trim().max(20000).optional(),
});
export type UpdateSurgeryStatusInput = z.infer<typeof updateSurgeryStatusSchema>;
