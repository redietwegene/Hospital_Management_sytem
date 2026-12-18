import { z } from "zod";
export { checkInSchema as appointmentCheckInSchema } from "../registration/registration.validation.js";
export type { CheckInInput as AppointmentCheckInInput } from "../registration/registration.validation.js";

const DAY = 24 * 60 * 60 * 1000;

export const listAppointmentsQuerySchema = z
  .object({ startDate: z.coerce.date(), endDate: z.coerce.date() })
  .refine((q) => q.endDate >= q.startDate, { path: ["endDate"], message: "endDate must not be before startDate" })
  .refine((q) => q.endDate.getTime() - q.startDate.getTime() <= 92 * DAY, {
    path: ["endDate"],
    message: "Ask for at most three months at a time",
  });
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;

export const patientIdParamSchema = z.object({ patientId: z.uuid() });

export const createAppointmentSchema = z
  .object({
    patientId: z.uuid().optional(),
    patientName: z.string().trim().min(1).max(200).optional(),
    patientPhone: z.string().trim().max(30).optional(),
    providerId: z.uuid().optional(),
    specialtyId: z.uuid().optional(),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    reason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((a) => a.patientId || a.patientName, { path: ["patientName"], message: "Choose a patient or enter a name" })
  .refine((a) => a.endTime > a.startTime, { path: ["endTime"], message: "The appointment must end after it starts" });
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

// Checking in goes through POST /appointments/:id/check-in, which opens the visit.
export const updateAppointmentStatusSchema = z.object({
  status: z.enum(["scheduled", "cancelled", "no_show"]),
});
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
