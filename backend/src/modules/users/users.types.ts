import { Prisma } from "../../generated/prisma/client.js";

// A staff member's name, for showing who did something (surgeon, driver, dispensed by…).
// Use this instead of `include: { user: true }`, which would send the password hash.
export const staffNameSelect = {
  id: true,
  givenName: true,
  familyName: true,
  title: true,
  profession: true,
} satisfies Prisma.UserSelect;

// Fields safe to return to clients. Never includes the password hash.
export const publicUserSelect = {
  id: true,
  username: true,
  email: true,
  givenName: true,
  familyName: true,
  title: true,
  phone: true,
  locale: true,
  status: true,
  mustChangePassword: true,
  allLocations: true,
  profession: true,
  licenseNumber: true,
  qualification: true,
  specialty: { select: { id: true, name: true } },
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roles: { select: { role: { select: { id: true, name: true, permissions: { select: { permissionKey: true } } } } } },
  extraPermissions: { select: { permissionKey: true } },
  locations: {
    select: { location: { select: { id: true, code: true, name: true, facilityId: true, isLoginLocation: true } } },
  },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

// Staff account as returned by the API: roles and locations flattened, plus the privileges the
// person actually has (from roles and extra privileges together).
export const toPublicUser = ({ roles, locations, extraPermissions, ...user }: UserRow) => {
  const extra = extraPermissions.map((p) => p.permissionKey).sort();
  const effective = new Set([...roles.flatMap((r) => r.role.permissions.map((p) => p.permissionKey)), ...extra]);
  return {
    ...user,
    roles: roles.map(({ role }) => ({ id: role.id, name: role.name })).sort((a, b) => a.name.localeCompare(b.name)),
    locations: locations.map((l) => l.location).sort((a, b) => a.name.localeCompare(b.name)),
    extraPermissions: extra,
    effectivePermissions: [...effective].sort(),
  };
};

export type PublicUser = ReturnType<typeof toPublicUser>;

export const roleSelect = {
  id: true,
  name: true,
  description: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
  permissions: { select: { permissionKey: true } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof roleSelect }>;

export interface RoleView {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export const toRoleView = ({ permissions, _count, ...role }: RoleRow): RoleView => ({
  ...role,
  permissions: permissions.map((p) => p.permissionKey).sort(),
  userCount: _count.users,
});
