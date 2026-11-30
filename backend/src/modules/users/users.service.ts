import { DbClient, prisma } from "../../config/database.js";
import { PERMISSION_MODULES, PERMISSIONS, PermissionKey } from "../../config/permissions.js";
import { ROLE_TEMPLATES } from "../../config/role-templates.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { buildPageMeta, toSkipTake } from "../../utils/pagination.js";
import { hashPassword } from "../../utils/password.js";
import { auditService } from "../audit/audit.service.js";
import { authRepository } from "../auth/auth.repository.js";
import { AuthUser } from "../auth/auth.types.js";
import { usersRepository } from "./users.repository.js";
import { toPublicUser, toRoleView } from "./users.types.js";
import {
  CreateRoleInput,
  CreateUserInput,
  ListUsersQuery,
  UpdateRoleInput,
  UpdateUserInput,
} from "./users.validation.js";

const escalationDenied = () =>
  forbidden("PRIVILEGE_ESCALATION", "You cannot grant permissions that you do not have yourself");

const assertHasAll = (actor: AuthUser, permissions: string[]) => {
  if (permissions.some((key) => !actor.permissions.includes(key as PermissionKey))) throw escalationDenied();
};

const validateRoleIds = async (roleIds: string[]) => {
  if (roleIds.length === 0) return;
  const roles = await usersRepository.findRolesByIds(roleIds);
  if (roles.length !== roleIds.length) throw badRequest("INVALID_ROLE", "One or more roles do not exist");
};

const validateLocationIds = async (locationIds: string[]) => {
  if (locationIds.length === 0) return;
  const locations = await usersRepository.findLocationsByIds(locationIds);
  if (locations.length !== locationIds.length) throw badRequest("INVALID_LOCATION", "One or more locations do not exist");
  if (locations.some((l) => !l.isActive)) throw badRequest("INVALID_LOCATION", "Inactive locations cannot be assigned");
};

const validateSpecialty = async (specialtyId: string | null | undefined) => {
  if (!specialtyId) return;
  const specialty = await usersRepository.findSpecialty(specialtyId);
  if (!specialty || !specialty.isActive) throw badRequest("INVALID_SPECIALTY", "Unknown or inactive specialty");
};

// The actor may only hand out roles whose permissions they hold themselves.
const assertCanGrantRoles = async (actor: AuthUser, roleIds: string[]) => {
  if (roleIds.length === 0) return;
  const roles = await usersRepository.findRolesByIds(roleIds);
  assertHasAll(actor, roles.flatMap((role) => role.permissions.map((p) => p.permissionKey)));
};

// Runs inside the transaction, so the change is rolled back if it would leave no administrator.
const ensureAdministratorRemains = async (db: DbClient) => {
  if ((await usersRepository.countActiveAdministrators(db)) === 0) {
    throw conflict("LAST_ADMINISTRATOR", "At least one active Administrator must remain");
  }
};

// Someone counts as on duty at a place if they used the app there within this window.
export const ON_DUTY_MINUTES = 30;

export const usersService = {
  // Who is where: for every active location, staff on duty there now and staff assigned to it.
  // Visible to everyone signed in, so colleagues can find each other.
  staffBoard: async () => {
    const [locations, staff, sessions] = await Promise.all([
      usersRepository.listBoardLocations(),
      usersRepository.listBoardStaff(),
      usersRepository.listActiveSessions(new Date(Date.now() - ON_DUTY_MINUTES * 60 * 1000)),
    ]);

    // Latest activity per location and user.
    const lastActive = new Map<string, Map<string, Date>>();
    for (const s of sessions) {
      if (!s.locationId) continue;
      const users = lastActive.get(s.locationId) ?? new Map<string, Date>();
      const previous = users.get(s.userId);
      if (!previous || s.createdAt > previous) users.set(s.userId, s.createdAt);
      lastActive.set(s.locationId, users);
    }

    const card = (u: (typeof staff)[number]) => ({
      id: u.id,
      title: u.title,
      givenName: u.givenName,
      familyName: u.familyName,
      profession: u.profession,
      specialty: u.specialty,
      roles: u.roles.map((r) => r.role.name).sort(),
    });

    const facilities = new Map<string, { id: string; name: string; locations: unknown[] }>();
    for (const l of locations) {
      const here = lastActive.get(l.id) ?? new Map<string, Date>();
      const onDuty = staff
        .filter((u) => here.has(u.id))
        .map((u) => ({ ...card(u), lastActiveAt: here.get(u.id)! }))
        .sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime());
      const assigned = staff.filter((u) => !here.has(u.id) && u.locations.some((x) => x.locationId === l.id)).map(card);

      const facility = facilities.get(l.facility.id) ?? { id: l.facility.id, name: l.facility.name, locations: [] };
      const { facility: _facility, ...location } = l;
      facility.locations.push({ ...location, onDuty, assigned });
      facilities.set(l.facility.id, facility);
    }

    return { onDutyMinutes: ON_DUTY_MINUTES, generatedAt: new Date(), facilities: [...facilities.values()] };
  },

  list: async (query: ListUsersQuery) => {
    const { skip, take } = toSkipTake(query);
    const [items, total] = await usersRepository.list(query, skip, take);
    return { items: items.map(toPublicUser), meta: buildPageMeta(query, total) };
  },

  get: async (id: string) => {
    const user = await usersRepository.findById(id);
    if (!user) throw notFound("User");
    return toPublicUser(user);
  },

  create: async (actor: AuthUser, input: CreateUserInput) => {
    if (await usersRepository.existsByUsername(input.username)) {
      throw conflict("USERNAME_TAKEN", "This username is already in use");
    }
    if (input.email && (await usersRepository.existsByEmail(input.email))) {
      throw conflict("EMAIL_TAKEN", "This email address is already in use");
    }

    await validateRoleIds(input.roleIds);
    await validateLocationIds(input.locationIds);
    await validateSpecialty(input.specialtyId);
    await assertCanGrantRoles(actor, input.roleIds);
    assertHasAll(actor, input.extraPermissions);

    const { temporaryPassword, roleIds, locationIds, extraPermissions, ...profile } = input;
    const passwordHash = await hashPassword(temporaryPassword);

    return prisma.$transaction(async (tx) => {
      const user = toPublicUser(
        await usersRepository.create(
          { ...profile, passwordHash, mustChangePassword: true, createdBy: actor.id, updatedBy: actor.id },
          { roleIds, locationIds, extraPermissions },
          tx,
        ),
      );
      await auditService.record({ action: "user.created", entityType: "user", entityId: user.id, after: user }, tx);
      return user;
    });
  },

  update: async (actor: AuthUser, id: string, input: UpdateUserInput) => {
    const before = await usersService.get(id);

    if (id === actor.id && input.status && input.status !== "active") {
      throw badRequest("SELF_DEACTIVATION", "You cannot deactivate your own account");
    }
    if (input.email && (await usersRepository.existsByEmail(input.email, id))) {
      throw conflict("EMAIL_TAKEN", "This email address is already in use");
    }

    if (input.roleIds) {
      await validateRoleIds(input.roleIds);
      const current = new Set(before.roles.map((r) => r.id));
      await assertCanGrantRoles(actor, input.roleIds.filter((roleId) => !current.has(roleId)));
    }
    if (input.locationIds) await validateLocationIds(input.locationIds);
    await validateSpecialty(input.specialtyId);
    if (input.extraPermissions) {
      assertHasAll(actor, input.extraPermissions.filter((key) => !before.extraPermissions.includes(key)));
    }

    const { roleIds, locationIds, extraPermissions, ...profile } = input;
    const deactivated = input.status !== undefined && input.status !== "active" && before.status === "active";
    // Re-activating a user also clears an automatic lockout.
    const unlock = input.status === "active" ? { failedLoginCount: 0, lockedUntil: null } : {};

    return prisma.$transaction(async (tx) => {
      const user = toPublicUser(
        await usersRepository.update(
          id,
          { ...profile, ...unlock, updatedBy: actor.id },
          { roleIds, locationIds, extraPermissions, grantedBy: actor.id },
          tx,
        ),
      );
      if (deactivated) await authRepository.revokeAllUserTokens(id, tx);
      await ensureAdministratorRemains(tx);
      await auditService.record({ action: "user.updated", entityType: "user", entityId: id, before, after: user }, tx);
      return user;
    });
  },

  resetPassword: async (actor: AuthUser, id: string, temporaryPassword: string) => {
    if (id === actor.id) {
      throw badRequest("SELF_RESET", "Use change password to change your own password");
    }
    const user = await usersRepository.findById(id);
    if (!user) throw notFound("User");

    const passwordHash = await hashPassword(temporaryPassword);
    await prisma.$transaction(async (tx) => {
      await authRepository.updatePassword(id, passwordHash, true, tx);
      await authRepository.revokeAllUserTokens(id, tx);
      await auditService.record({ action: "user.password.reset", entityType: "user", entityId: id }, tx);
    });
  },

  // ─── Roles ───

  // Grouped by module, in display order, for the role editor.
  listPermissions: () =>
    PERMISSION_MODULES.map((module) => ({
      key: module.key,
      label: module.label,
      permissions: Object.entries(PERMISSIONS)
        .filter(([, definition]) => definition.module === module.key)
        .map(([key, definition]) => ({
          key,
          description: definition.description,
          sensitive: "sensitive" in definition && definition.sensitive,
        })),
    })),

  listRoleTemplates: () => ROLE_TEMPLATES,

  listRoles: async () => (await usersRepository.listRoles()).map(toRoleView),

  getRole: async (id: string) => {
    const role = await usersRepository.findRoleById(id);
    if (!role) throw notFound("Role");
    return toRoleView(role);
  },

  createRole: async (actor: AuthUser, input: CreateRoleInput) => {
    if (await usersRepository.existsRoleByName(input.name)) {
      throw conflict("ROLE_NAME_TAKEN", "A role with this name already exists");
    }
    assertHasAll(actor, input.permissions);

    return prisma.$transaction(async (tx) => {
      const role = toRoleView(
        await usersRepository.createRole({ name: input.name, description: input.description }, input.permissions, tx),
      );
      await auditService.record({ action: "role.created", entityType: "role", entityId: role.id, after: role }, tx);
      return role;
    });
  },

  updateRole: async (actor: AuthUser, id: string, input: UpdateRoleInput) => {
    const existing = await usersRepository.findRoleById(id);
    if (!existing) throw notFound("Role");
    const before = toRoleView(existing);

    if (before.isSystem && (input.name !== undefined || input.permissions !== undefined)) {
      throw forbidden("SYSTEM_ROLE", "Built-in roles cannot be renamed or have their permissions changed");
    }
    if (input.name && (await usersRepository.existsRoleByName(input.name, id))) {
      throw conflict("ROLE_NAME_TAKEN", "A role with this name already exists");
    }
    if (input.permissions) {
      const added = input.permissions.filter((key) => !before.permissions.includes(key));
      assertHasAll(actor, added);
    }

    return prisma.$transaction(async (tx) => {
      const role = toRoleView(
        await usersRepository.updateRole(id, { name: input.name, description: input.description }, input.permissions, tx),
      );
      await auditService.record({ action: "role.updated", entityType: "role", entityId: id, before, after: role }, tx);
      return role;
    });
  },

  deleteRole: async (id: string) => {
    const existing = await usersRepository.findRoleById(id);
    if (!existing) throw notFound("Role");
    const role = toRoleView(existing);

    if (role.isSystem) throw forbidden("SYSTEM_ROLE", "Built-in roles cannot be deleted");
    if (role.userCount > 0) throw conflict("ROLE_IN_USE", "Remove this role from all users before deleting it");

    await prisma.$transaction(async (tx) => {
      await usersRepository.deleteRole(id, tx);
      await auditService.record({ action: "role.deleted", entityType: "role", entityId: id, before: role }, tx);
    });
  },
};
