import { z } from "zod";
import { DiagnosisCertainty, OrderCategory, OrderPriority } from "../../generated/prisma/enums.js";

const text = (max: number) => z.string().trim().max(max).nullable().optional();

export const noteSchema = z.object({
  subjective: text(10000),
  objective: text(10000),
  assessment: text(10000),
  plan: text(10000),
});

export const diagnosisCodeQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
});

export const addDiagnosisSchema = z
  .object({
    // From the code list, or free text when the diagnosis isn't in it.
    code: z.string().trim().min(1).max(20).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    certainty: z.enum(DiagnosisCertainty).default("provisional"),
    isPrimary: z.boolean().default(false),
  })
  .refine((v) => v.code || v.title, { message: "Choose a diagnosis or type one" });

export const updateDiagnosisSchema = z.object({
  certainty: z.enum(DiagnosisCertainty).optional(),
  isPrimary: z.boolean().optional(),
});

export const importCodesSchema = z.object({
  system: z.string().trim().min(1).max(30).default("ICD-10"),
  codes: z
    .array(z.object({ code: z.string().trim().min(1).max(20), title: z.string().trim().min(1).max(500) }))
    .min(1)
    .max(100_000),
});

const parameterSchema = z
  .object({
    code: z.string().trim().min(1).max(30),
    name: z.string().trim().min(1).max(100),
    unit: z.string().trim().max(30).nullable().optional(),
    kind: z.enum(["number", "text", "choice"]).default("number"),
    low: z.number().nullable().optional(),
    high: z.number().nullable().optional(),
    options: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    abnormal: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  })
  .refine((p) => p.kind !== "choice" || (p.options?.length ?? 0) > 0, { message: "Add the possible answers", path: ["options"] });

const parametersSchema = z
  .array(parameterSchema)
  .max(60)
  .refine((ps) => new Set(ps.map((p) => p.code.toUpperCase())).size === ps.length, { message: "Result field codes must be unique" });

export const listTestsQuerySchema = z.object({
  category: z.enum(OrderCategory).optional(),
  includeInactive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .default(false),
});

export const createTestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(200),
  category: z.enum(OrderCategory),
  specimen: text(100),
  modality: text(100),
  parameters: parametersSchema.default([]),
  // Price in the currency's minor unit (e.g. cents / santim). Billing staff only; 0 until they set it.
  priceMinor: z.number().int().min(0).max(1_000_000_000).optional(),
});

export const updateTestSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  specimen: text(100),
  modality: text(100),
  parameters: parametersSchema.optional(),
  priceMinor: z.number().int().min(0).max(1_000_000_000).optional(),
  isActive: z.boolean().optional(),
});

export const placeOrderSchema = z.object({
  testIds: z
    .array(z.uuid())
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, { message: "A test is listed twice" }),
  priority: z.enum(OrderPriority).default("routine"),
  clinicalNote: z.string().trim().max(1000).optional(),
  // Where the tests are done, when the hospital has more than one lab / imaging room.
  performLocations: z.object({ laboratory: z.uuid().optional(), imaging: z.uuid().optional() }).default({}),
  // The consultation step to finish because the patient now goes for the tests.
  completeEntryId: z.uuid().optional(),
});

export const orderPaymentSchema = z.object({
  laboratory: z.boolean(),
  imaging: z.boolean(),
});

export type NoteInput = z.infer<typeof noteSchema>;
export type AddDiagnosisInput = z.infer<typeof addDiagnosisSchema>;
export type UpdateDiagnosisInput = z.infer<typeof updateDiagnosisSchema>;
export type ImportCodesInput = z.infer<typeof importCodesSchema>;
export type ListTestsQuery = z.infer<typeof listTestsQuerySchema>;
export type CreateTestInput = z.infer<typeof createTestSchema>;
export type UpdateTestInput = z.infer<typeof updateTestSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type OrderPaymentInput = z.infer<typeof orderPaymentSchema>;
