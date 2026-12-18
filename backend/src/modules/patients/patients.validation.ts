import { z } from "zod";
import { Sex } from "../../generated/prisma/enums.js";
import { paginationQuerySchema } from "../../utils/pagination.js";

const requiredName = z.string().trim().min(1, "Required").max(100);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

export const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+0-9()\-\s./]*$/, "Phone may contain only digits, spaces and + ( ) - . /")
  .refine((v) => v.replace(/\D/g, "").length >= 5, "Enter a valid phone number");

const identifierSchema = z.object({
  typeId: z.uuid(),
  value: z.string().trim().min(1).max(60),
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  relationship: optionalText(60),
  phone: phoneSchema.nullable().optional(),
});

const birthDateSchema = z.iso
  .date()
  .refine((v) => new Date(v) <= new Date(), "Birth date cannot be in the future")
  .nullable()
  .optional();

// Either an exact birth date, or an estimated age ("about 40 years", "about 6 months").
const estimatedAgeSchema = z
  .object({
    years: z.number().int().min(0).max(130),
    months: z.number().int().min(0).max(11).default(0),
  })
  .nullable()
  .optional();

const profileFields = {
  givenName: requiredName,
  middleName: optionalText(100),
  familyName: requiredName,
  phone: phoneSchema,
  sex: z.enum(Sex),
  birthDate: birthDateSchema,
  estimatedAge: estimatedAgeSchema,
  email: z.email().trim().toLowerCase().nullable().optional().or(z.literal("").transform(() => null)),
  addressLine: optionalText(200),
  city: optionalText(100),
  region: optionalText(100),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter ISO country code")
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  occupation: optionalText(100),
  // The patient asked not to receive SMS messages.
  smsOptOut: z.boolean().optional(),
  notes: optionalText(1000),
};

const oneBirthInput = (v: { birthDate?: string | null; estimatedAge?: unknown }) => !(v.birthDate && v.estimatedAge);
const oneBirthInputError = { message: "Give either a birth date or an estimated age, not both", path: ["estimatedAge"] };

export const createPatientSchema = z
  .object({
    ...profileFields,
    sex: profileFields.sex.default("unknown"),
    identifiers: z.array(identifierSchema).max(10).default([]),
    contacts: z.array(contactSchema).max(5).default([]),
  })
  .refine(oneBirthInput, oneBirthInputError);

export const updatePatientSchema = z
  .object({
    ...profileFields,
    // When present, these replace the current lists.
    identifiers: z.array(identifierSchema).max(10),
    contacts: z.array(contactSchema).max(5),
  })
  .partial()
  .refine(oneBirthInput, oneBirthInputError);

export const searchPatientsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});

export const duplicatesQuerySchema = z.object({
  givenName: z.string().trim().max(100).default(""),
  familyName: z.string().trim().max(100).default(""),
  phone: z.string().trim().max(30).default(""),
  excludeId: z.uuid().optional(),
});

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type SearchPatientsQuery = z.infer<typeof searchPatientsQuerySchema>;
export type DuplicatesQuery = z.infer<typeof duplicatesQuerySchema>;
