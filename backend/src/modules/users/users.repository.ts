import { DbClient, prisma } from "../../config/database.js";
import { ADMINISTRATOR_ROLE } from "../../config/permissions.js";
import { Prisma } from "../../generated/prisma/client.js";
import { publicUserSelect, roleSelect } from "./users.types.js";
import { ListUsersQuery } from "./users.validation.js";

const buildUserWhere = (query: ListUsersQuery): Prisma.UserWhereInput => ({
  status: query.status,
  roles: query.roleId ? { some: { roleId: query.roleId } } : undefined,
  profession: query.profession,
  specialtyId: query.specialtyId,
  OR: query.search
    ? [
        { username: { contains: query.search, mode: "insensitive" } },
        { givenName: { contains: query.search, mode: "insensitive" } },
        { familyName: { contains: query.search, mode: "insensitive" } },
        { email: { contains: query.search, mode: "insensitive" } },
      ]
    : undefined,
});

export const usersRepository = {
  list: (query: ListUsersQuery, skip: number, take: number) => {
    const where = buildUserWhere(query);
    return prisma.$transaction([
      prisma.user.findMany({
        where,
        select: publicUserSelect,
        orderBy: [{ familyName: "asc" }, { givenName: "asc" }],
        skip,
        take,
      }),
      prisma.user.count({ where }),
    ]);
  },

  findById: (id: string, db: DbClient = prisma) =>
    db.user.findUnique({ where: { id }, select: publicUserSelect }),

  existsByUsername: async (username: string) => (await prisma.user.count({ where: { username } })) > 0,

  existsByEmail: async (email: string, excludeUserId?: string) =>
    (await prisma.user.count({ where: { email, id: excludeUserId ? { not: excludeUserId } : undefined } })) > 0,

  create: (
    data: Prisma.UserUncheckedCreateInput,
    lists: { roleIds: string[]; locationIds: string[]; extraPermissions: string[] },
    db: DbClient,
  ) =>
    db.user.create({
      data: {
        ...data,
        roles: { create: lists.roleIds.map((roleId) => ({ roleId })) },
        locations: { create: lists.locationIds.map((locationId) => ({ locationId })) },
        extraPermissions: { create: lists.extraPermissions.map((permissionKey) => ({ permissionKey, grantedBy: data.createdBy })) },
      },
      select: publicUserSelect,
    }),

  // Each list replaces the current one when given.
  update: async (
    id: string,
    data: Prisma.UserUncheckedUpdateInput,
    lists: { roleIds?: string[]; locationIds?: string[]; extraPermissions?: string[]; grantedBy: string },
    db: DbClient,
  ) => {
    const { roleIds, locationIds, extraPermissions } = lists;
    if (extraPermissions) {
      await db.userPermission.deleteMany({ where: { userId: id } });
      await db.userPermission.createMany({
        data: extraPermissions.map((permissionKey) => ({ userId: id, permissionKey, grantedBy: lists.grantedBy })),
      });
    }
    if (roleIds) {
      await db.userRole.deleteMany({ where: { userId: id } });
      await db.userRole.createMany({ data: roleIds.map((roleId) => ({ roleId, userId: id })) });
    }
    if (locationIds) {
      await db.userLocation.deleteMany({ where: { userId: id } });
      await db.userLocation.createMany({ data: locationIds.map((locationId) => ({ locationId, userId: id })) });
    }
    return db.user.update({ where: { id }, data, select: publicUserSelect });
  },

  countActiveAdministrators: (db: DbClient) =>
    db.user.count({
      where: { status: "active", roles: { some: { role: { name: ADMINISTRATOR_ROLE, isSystem: true } } } },
    }),

  // ─── Roles ───

  listRoles: () => prisma.role.findMany({ select: roleSelect, orderBy: { name: "asc" } }),

  findRoleById: (id: string, db: DbClient = prisma) => db.role.findUnique({ where: { id }, select: roleSelect }),

  findRolesByIds: (ids: string[]) =>
    prisma.role.findMany({ where: { id: { in: ids } }, include: { permissions: true } }),

  existsRoleByName: async (name: string, excludeRoleId?: string) =>
    (await prisma.role.count({
      where: { name: { equals: name, mode: "insensitive" }, id: excludeRoleId ? { not: excludeRoleId } : undefined },
    })) > 0,

  createRole: (data: { name: string; description?: string | null }, permissions: string[], db: DbClient) =>
    db.role.create({
      data: { ...data, permissions: { create: permissions.map((permissionKey) => ({ permissionKey })) } },
      select: roleSelect,
    }),

  updateRole: async (
    id: string,
    data: { name?: string; description?: string | null },
    permissions: string[] | undefined,
    db: DbClient,
  ) => {
    if (permissions) {
      await db.rolePermission.deleteMany({ where: { roleId: id } });
      await db.rolePermission.createMany({ data: permissions.map((permissionKey) => ({ roleId: id, permissionKey })) });
    }
    return db.role.update({ where: { id }, data, select: roleSelect });
  },

  deleteRole: (id: string, db: DbClient) => db.role.delete({ where: { id } }),

  findSpecialty: (id: string) => prisma.specialty.findUnique({ where: { id } }),

  // ─── Staff board ───

  listBoardLocations: () =>
    prisma.location.findMany({
      where: { isActive: true, facility: { isActive: true } },
      select: {
        id: true,
        code: true,
        name: true,
        parentId: true,
        services: true,
        isLoginLocation: true,
        specialty: { select: { id: true, name: true } },
        facility: { select: { id: true, name: true } },
      },
      orderBy: { name: "asc" },
    }),

  listBoardStaff: () =>
    prisma.user.findMany({
      where: { status: "active" },
      select: {
        id: true,
        title: true,
        givenName: true,
        familyName: true,
        profession: true,
        specialty: { select: { id: true, name: true } },
        roles: { select: { role: { select: { name: true } } } },
        locations: { select: { locationId: true } },
      },
      orderBy: [{ familyName: "asc" }, { givenName: "asc" }],
    }),

  // Sign-ins used at a location since `since` (tokens rotate every few minutes while the app is open).
  listActiveSessions: (since: Date) =>
    prisma.refreshToken.findMany({
      where: { revokedAt: null, createdAt: { gte: since }, locationId: { not: null }, user: { status: "active" } },
      select: { userId: true, locationId: true, createdAt: true },
    }),

  findLocationsByIds: (ids: string[]) =>
    prisma.location.findMany({ where: { id: { in: ids } }, select: { id: true, isActive: true } }),
};
