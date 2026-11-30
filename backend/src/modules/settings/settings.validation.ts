import { z } from "zod";
import { LocationService } from "../../generated/prisma/enums.js";

const TIME_ZONES = new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);
const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
const CALENDARS = new Set(Intl.supportedValuesOf("calendar"));

const isLocale = (value: string) => {
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
};

const codeSchema = (max: number) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(new RegExp(`^[A-Z0-9_-]{1,${max}}$`), "Use 1–" + max + " letters, numbers, dashes or underscores");

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const facilityFields = {
  code: codeSchema(20),
  name: z.string().trim().min(2).max(120),
  timeZone: z.string().refine((v) => TIME_ZONES.has(v), "Unknown time zone"),
  locale: z.string().trim().refine(isLocale, "Unknown locale"),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => CURRENCIES.has(v), "Unknown ISO 4217 currency code"),
  calendar: z.string().refine((v) => CALENDARS.has(v), "Unknown calendar"),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  region: optionalText(100),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter ISO country code")
    .nullable()
    .optional(),
  phone: optionalText(30),
  email: z.email().trim().toLowerCase().nullable().optional(),
  isActive: z.boolean(),
};

export const createFacilitySchema = z.object({
  ...facilityFields,
  timeZone: facilityFields.timeZone.default("UTC"),
  locale: facilityFields.locale.default("en"),
  currency: facilityFields.currency.default("USD"),
  calendar: facilityFields.calendar.default("gregory"),
  isActive: facilityFields.isActive.default(true),
});

export const updateFacilitySchema = z.object(facilityFields).partial();

const servicesSchema = z.array(z.enum(LocationService)).transform((values) => [...new Set(values)]);

export const createLocationSchema = z.object({
  facilityId: z.uuid(),
  parentId: z.uuid().nullable().optional(),
  code: codeSchema(30),
  name: z.string().trim().min(2).max(120),
  description: optionalText(255),
  isLoginLocation: z.boolean().default(false),
  services: servicesSchema.default([]),
  specialtyId: z.uuid().nullable().optional(),
});

export const updateLocationSchema = z.object({
  parentId: z.uuid().nullable().optional(),
  code: codeSchema(30).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: optionalText(255),
  isLoginLocation: z.boolean().optional(),
  services: servicesSchema.optional(),
  specialtyId: z.uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

// Suggested next steps from a location (replaces the whole list).
export const locationRoutesSchema = z.object({
  routes: z
    .array(
      z
        .object({
          toLocationId: z.uuid(),
          service: z.enum(LocationService),
          minAgeYears: z.number().int().min(0).max(130).nullable().optional(),
          maxAgeYears: z.number().int().min(1).max(130).nullable().optional(),
        })
        .refine((r) => r.minAgeYears == null || r.maxAgeYears == null || r.minAgeYears < r.maxAgeYears, {
          message: "Minimum age must be below maximum age",
        }),
    )
    .max(20),
});

export const createSpecialtySchema = z.object({
  code: codeSchema(20),
  name: z.string().trim().min(2).max(120),
});

export const updateSpecialtySchema = z.object({
  code: codeSchema(20).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
});

const queryBoolean = z.enum(["true", "false"]).transform((v) => v === "true");

export const listLocationsQuerySchema = z.object({
  facilityId: z.uuid().optional(),
  includeInactive: queryBoolean.default(false),
});

export type CreateFacilityInput = z.infer<typeof createFacilitySchema>;
export type UpdateFacilityInput = z.infer<typeof updateFacilitySchema>;
export type CreateLocationInput = z.infer<typeof createLocationSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type LocationRoutesInput = z.infer<typeof locationRoutesSchema>;
export type CreateSpecialtyInput = z.infer<typeof createSpecialtySchema>;
export type UpdateSpecialtyInput = z.infer<typeof updateSpecialtySchema>;
export type ListLocationsQuery = z.infer<typeof listLocationsQuerySchema>;
