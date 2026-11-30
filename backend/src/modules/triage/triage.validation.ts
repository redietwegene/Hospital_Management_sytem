import { z } from "zod";
import { TriageCategory } from "../../generated/prisma/enums.js";
import { destinationSchema } from "../registration/registration.validation.js";

// Plausibility limits catch typing errors (e.g. 370 instead of 37.0); they are not clinical ranges.
const measure = (min: number, max: number, integer = false) =>
  (integer ? z.number().int() : z.number()).min(min).max(max).nullable().optional();

export const vitalsSchema = z.object({
  temperatureC: measure(25, 45),
  pulse: measure(20, 300, true),
  respiratoryRate: measure(2, 100, true),
  systolic: measure(40, 300, true),
  diastolic: measure(20, 200, true),
  spo2: measure(30, 100, true),
  weightKg: measure(0.2, 500),
  heightCm: measure(20, 260),
  painScore: measure(0, 10, true),
});

export const recordTriageSchema = z
  .object({
    category: z.enum(TriageCategory),
    chiefComplaint: z.string().trim().max(500).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    vitals: vitalsSchema.optional(),
    // The triage queue entry being finished, if the patient came through a queue.
    queueEntryId: z.uuid().optional(),
    next: destinationSchema.optional(),
    endVisit: z.boolean().default(false),
  })
  .refine((v) => !(v.vitals?.systolic && v.vitals?.diastolic && v.vitals.diastolic >= v.vitals.systolic), {
    message: "Diastolic pressure must be lower than systolic",
    path: ["vitals", "diastolic"],
  });

export type VitalsInput = z.infer<typeof vitalsSchema>;
export type RecordTriageInput = z.infer<typeof recordTriageSchema>;
