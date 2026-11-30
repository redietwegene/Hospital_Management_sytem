import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";

const userWithAccess = {
  roles: { include: { role: { include: { permissions: true } } } },
  extraPermissions: { select: { permissionKey: true } },
  locations: { select: { locationId: true } },
} satisfies Prisma.UserInclude;

export type UserWithAccess = Prisma.UserGetPayload<{ include: typeof userWithAccess }>;

export const authRepository = {
  findUserByUsername: (username: string) =>
    prisma.user.findUnique({ where: { username }, include: userWithAccess }),

  findUserById: (id: string) => prisma.user.findUnique({ where: { id }, include: userWithAccess }),

  recordFailedLogin: (id: string, failedLoginCount: number, lockedUntil: Date | null) =>
    prisma.user.update({ where: { id }, data: { failedLoginCount, lockedUntil } }),

  recordSuccessfulLogin: (id: string) =>
    prisma.user.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    }),

  updatePassword: (id: string, passwordHash: string, mustChangePassword: boolean, db: DbClient = prisma) =>
    db.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    }),

  createRefreshToken: (data: Prisma.RefreshTokenUncheckedCreateInput, db: DbClient = prisma) =>
    db.refreshToken.create({ data }),

  findRefreshToken: (tokenHash: string) => prisma.refreshToken.findUnique({ where: { tokenHash } }),

  // Returns false if the token was already revoked (e.g. used concurrently).
  revokeRefreshToken: async (id: string, replacedBy: string | null, db: DbClient = prisma) => {
    const result = await db.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date(), replacedBy },
    });
    return result.count === 1;
  },

  setRefreshTokenLocation: (id: string, locationId: string | null) =>
    prisma.refreshToken.update({ where: { id }, data: { locationId } }),

  revokeTokenFamily: (familyId: string) =>
    prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } }),

  revokeAllUserTokens: (userId: string, db: DbClient = prisma) =>
    db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
};
