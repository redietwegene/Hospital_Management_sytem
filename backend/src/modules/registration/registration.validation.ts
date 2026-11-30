import { z } from "zod";
import { LocationService, PaymentMode, Sex, VisitType } from "../../generated/prisma/enums.js";
import { phoneSchema } from "../patients/patients.validation.js";

export const destinationSchema = z.object({
  locationId: z.uuid(),
  service: z.enum(LocationService),
  note: z.string().trim().max(500).optional(),
  // Specialty the patient needs (optional).
  specialtyId: z.uuid().nullable().optional(),
  // A specific clinician to see the patient (optional).
  assignedToId: z.uuid().nullable().optional(),
});

export const checkInSchema = z.object({
  patientId: z.uuid(),
  type: z.enum(VisitType).default("outpatient"),
  // Cash patients pay at the cashier; insurance / credit / free are billed later and never held.
  paymentMode: z.enum(PaymentMode).default("cash"),
  // The first queue the patient joins, e.g. Triage Adult. Can be the current location.
  destination: destinationSchema,
});

// Emergency admission by whoever receives the patient: an existing patient, or only what is known now.
export const emergencyAdmitSchema = z
  .object({
    patientId: z.uuid().optional(),
    newPatient: z
      .object({
        givenName: z.string().trim().max(100).optional(),
        familyName: z.string().trim().max(100).optional(),
        phone: phoneSchema.optional(),
        sex: z.enum(Sex).default("unknown"),
        estimatedAgeYears: z.number().int().min(0).max(130).optional(),
      })
      .optional(),
    paymentMode: z.enum(PaymentMode).default("cash"),
  })
  .refine((v) => !!v.patientId !== !!v.newPatient, { message: "Choose an existing patient or enter a new one" });

export const queueQuerySchema = z.object({
  service: z.enum(LocationService).optional(),
});

export const completeEntrySchema = z.object({
  // Where the patient goes next; omit when this was the last step.
  next: destinationSchema.optional(),
  // Close the visit (patient leaves the hospital).
  endVisit: z.boolean().default(false),
});

export const cancelEntrySchema = z.object({
  reason: z.string().trim().min(1).max(200),
});

export const endVisitSchema = z.object({
  status: z.enum(["completed", "cancelled"]).default("completed"),
});

export const destinationsQuerySchema = z.object({
  patientId: z.uuid().optional(),
  specialtyId: z.uuid().optional(),
});

export type Destination = z.infer<typeof destinationSchema>;
export type CheckInInput = z.infer<typeof checkInSchema>;
export type QueueQuery = z.infer<typeof queueQuerySchema>;
export type EmergencyAdmitInput = z.infer<typeof emergencyAdmitSchema>;
export type CompleteEntryInput = z.infer<typeof completeEntrySchema>;
export type CancelEntryInput = z.infer<typeof cancelEntrySchema>;
export type EndVisitInput = z.infer<typeof endVisitSchema>;
export type DestinationsQuery = z.infer<typeof destinationsQuerySchema>;
