import { z } from "zod";
import { PERMISSION_KEYS, PermissionKey } from "../../config/permissions.js";
import { Profession, UserStatus } from "../../generated/prisma/enums.js";
import { paginationQuerySchema } from "../../utils/pagination.js";
import { passwordSchema } from "../auth/auth.validation.js";

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(50)
  .regex(/^[a-z0-9._-]+$/, "Username may contain only letters, numbers, dots, dashes and underscores");

const nameSchema = z.string().trim().min(1).max(100);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const permissionKeysSchema = z
  .array(z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]]))
  .transform((keys) => [...new Set(keys)]);

// Describes the clinician; does not change what they may do.
const clinicianFields = {
  profession: z.enum(Profession).nullable().optional(),
  specialtyId: z.uuid().nullable().optional(),
  licenseNumber: optionalText(60),
  qualification: optionalText(120),
};

const idListSchema = z
  .array(z.uuid())
  .max(100)
  .transform((ids) => [...new Set(ids)]);

export const createUserSchema = z.object({
  username: usernameSchema,
  email: z.email().trim().toLowerCase().optional(),
  givenName: nameSchema,
  familyName: nameSchema,
  title: optionalText(50),
  phone: optionalText(30),
  locale: optionalText(20),
  // The user must replace it at first sign-in.
  temporaryPassword: passwordSchema,
  roleIds: idListSchema.default([]),
  // Where the user may sign in. A group location allows every login location below it.
  locationIds: idListSchema.default([]),
  allLocations: z.boolean().default(false),
  // Privileges for this person only, on top of their roles (add-only).
  extraPermissions: permissionKeysSchema.default([]),
  ...clinicianFields,
});

export const updateUserSchema = z.object({
  email: z.email().trim().toLowerCase().nullable().optional(),
  givenName: nameSchema.optional(),
  familyName: nameSchema.optional(),
  title: optionalText(50),
  phone: optionalText(30),
  locale: optionalText(20),
  status: z.enum(UserStatus).optional(),
  // When present, these replace the user's current roles / locations.
  roleIds: idListSchema.optional(),
  locationIds: idListSchema.optional(),
  allLocations: z.boolean().optional(),
  extraPermissions: permissionKeysSchema.optional(),
  ...clinicianFields,
});

export const listUsersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(UserStatus).optional(),
  roleId: z.uuid().optional(),
  profession: z.enum(Profession).optional(),
  specialtyId: z.uuid().optional(),
});

export const resetPasswordSchema = z.object({
  temporaryPassword: passwordSchema,
});

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: optionalText(255),
  permissions: permissionKeysSchema.default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: optionalText(255),
  permissions: permissionKeysSchema.optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
