import { z } from "zod";

export const createAmbulanceSchema = z.object({
  vehicleNumber: z.string().trim().min(1).max(50),
  model: z.string().trim().max(100).optional(),
});
export type CreateAmbulanceInput = z.infer<typeof createAmbulanceSchema>;

export const dispatchAmbulanceSchema = z.object({
  ambulanceId: z.uuid(),
  driverId: z.uuid().optional(),
  pickupLocation: z.string().trim().min(1).max(500),
  patientName: z.string().trim().max(200).optional(),
  emergencyDetails: z.string().trim().max(2000).optional(),
});
export type DispatchAmbulanceInput = z.infer<typeof dispatchAmbulanceSchema>;

export const updateDispatchStatusSchema = z.object({
  status: z.enum(["en_route", "arrived", "completed", "cancelled"]),
});
export type UpdateDispatchStatusInput = z.infer<typeof updateDispatchStatusSchema>;
