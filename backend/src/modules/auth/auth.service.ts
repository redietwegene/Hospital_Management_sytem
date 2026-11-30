import { randomUUID } from "node:crypto";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { isPermissionKey, PermissionKey } from "../../config/permissions.js";
import { badRequest, forbidden, unauthorized } from "../../utils/errors.js";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "../../utils/password.js";
import { auditService } from "../audit/audit.service.js";
import { settingsRepository } from "../settings/settings.repository.js";
import { settingsService } from "../settings/settings.service.js";
import { authRepository, UserWithAccess } from "./auth.repository.js";
import { AuthUser, SessionLocation, SessionMeta, SessionResult, SessionTokens } from "./auth.types.js";
import { generateRefreshToken, hashToken, signAccessToken } from "./tokens.js";

const invalidCredentials = () => unauthorized("INVALID_CREDENTIALS", "Invalid username or password");
const sessionInvalid = () => unauthorized("SESSION_INVALID", "Your session is no longer valid. Please sign in again.");

const toAuthUser = (user: UserWithAccess): AuthUser => {
  const permissions = new Set<PermissionKey>();
  const keys = [
    ...user.roles.flatMap((userRole) => userRole.role.permissions.map((p) => p.permissionKey)),
    ...user.extraPermissions.map((p) => p.permissionKey),
  ];
  for (const key of keys) {
    if (isPermissionKey(key)) permissions.add(key);
  }
  return {
    id: user.id,
    username: user.username,
    givenName: user.givenName,
    familyName: user.familyName,
    email: user.email,
    locale: user.locale,
    mustChangePassword: user.mustChangePassword,
    roles: user.roles.map((userRole) => ({ id: userRole.role.id, name: userRole.role.name })),
    permissions: [...permissions].sort(),
  };
};

const refreshTokenExpiry = () => new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

// The user's login locations, and which one applies: the preferred one if still allowed,
// otherwise the only one when there is exactly one.
const resolveLocations = async (user: UserWithAccess, preferredId: string | null) => {
  const locations = await settingsService.allowedLoginLocations({
    allLocations: user.allLocations,
    locationIds: user.locations.map((l) => l.locationId),
  });
  const location = locations.find((l) => l.id === preferredId) ?? (locations.length === 1 ? locations[0] : null);
  return { location, locations };
};

const startSession = async (
  user: UserWithAccess,
  meta: SessionMeta,
  preferredLocationId: string | null = null,
): Promise<SessionResult> => {
  const { location, locations } = await resolveLocations(user, preferredLocationId);
  const refreshToken = generateRefreshToken();
  await authRepository.createRefreshToken({
    userId: user.id,
    familyId: randomUUID(),
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshTokenExpiry(),
    locationId: location?.id ?? null,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  const tokens: SessionTokens = {
    accessToken: signAccessToken(user.id, location?.id ?? null),
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
  };
  return { ...tokens, user: toAuthUser(user), location, locations };
};

const recordLoginFailure = (reason: string, username: string, actorId: string | null) =>
  auditService.record({
    action: "auth.login.failed",
    entityType: "user",
    entityId: actorId,
    actorId,
    metadata: { username, reason },
  });

export const authService = {
  login: async (username: string, password: string, meta: SessionMeta): Promise<SessionResult> => {
    const user = await authRepository.findUserByUsername(username);
    if (!user) {
      await verifyAgainstDummy(password);
      await recordLoginFailure("unknown_user", username, null);
      throw invalidCredentials();
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await recordLoginFailure("locked", username, user.id);
      throw unauthorized("ACCOUNT_LOCKED", "Too many failed sign-in attempts. Try again later.");
    }

    if (!(await verifyPassword(user.passwordHash, password))) {
      const failedCount = user.failedLoginCount + 1;
      const lock = failedCount >= env.MAX_FAILED_LOGINS;
      await authRepository.recordFailedLogin(
        user.id,
        lock ? 0 : failedCount,
        lock ? new Date(Date.now() + env.LOCKOUT_MINUTES * 60 * 1000) : null,
      );
      await recordLoginFailure(lock ? "bad_password_locked" : "bad_password", username, user.id);
      throw invalidCredentials();
    }

    // Checked after the password so account status isn't revealed to someone guessing passwords.
    if (user.status !== "active") {
      await recordLoginFailure(`status_${user.status}`, username, user.id);
      throw unauthorized("ACCOUNT_DISABLED", "This account is disabled. Contact your administrator.");
    }

    await authRepository.recordSuccessfulLogin(user.id);
    const session = await startSession(user, meta);
    await auditService.record({
      action: "auth.login.succeeded",
      entityType: "user",
      entityId: user.id,
      actorId: user.id,
      metadata: session.location ? { locationId: session.location.id } : undefined,
    });
    return session;
  },

  // Rotates the refresh token. Presenting a token that was already rotated means it
  // may have been stolen, so the whole login (token family) is revoked.
  refresh: async (refreshToken: string, meta: SessionMeta): Promise<SessionResult> => {
    const stored = await authRepository.findRefreshToken(hashToken(refreshToken));
    if (!stored) throw sessionInvalid();

    const reuseDetected = async () => {
      await authRepository.revokeTokenFamily(stored.familyId);
      await auditService.record({
        action: "auth.refresh.reuse_detected",
        entityType: "user",
        entityId: stored.userId,
        actorId: stored.userId,
      });
      return sessionInvalid();
    };

    if (stored.revokedAt) throw await reuseDetected();
    if (stored.expiresAt <= new Date()) throw unauthorized("SESSION_EXPIRED", "Your session has expired. Please sign in again.");

    const user = await authRepository.findUserById(stored.userId);
    if (!user || user.status !== "active") {
      await authRepository.revokeTokenFamily(stored.familyId);
      throw sessionInvalid();
    }

    const { location, locations } = await resolveLocations(user, stored.locationId);
    const nextToken = generateRefreshToken();
    const rotated = await prisma.$transaction(async (tx) => {
      const created = await authRepository.createRefreshToken(
        {
          userId: user.id,
          familyId: stored.familyId,
          tokenHash: hashToken(nextToken),
          expiresAt: refreshTokenExpiry(),
          locationId: location?.id ?? null,
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      const revoked = await authRepository.revokeRefreshToken(stored.id, created.id, tx);
      if (!revoked) throw new Error("REFRESH_RACE");
      return true;
    }).catch((err: unknown) => {
      if (err instanceof Error && err.message === "REFRESH_RACE") return false;
      throw err;
    });
    if (!rotated) throw await reuseDetected();

    return {
      accessToken: signAccessToken(user.id, location?.id ?? null),
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshToken: nextToken,
      user: toAuthUser(user),
      location,
      locations,
    };
  },

  // Switches the location of the current login. The refresh token keeps the choice, so
  // it survives token refreshes; a new access token carrying it is returned.
  selectLocation: async (
    refreshToken: string | undefined,
    userId: string,
    locationId: string,
  ): Promise<Omit<SessionResult, "refreshToken">> => {
    const stored = refreshToken ? await authRepository.findRefreshToken(hashToken(refreshToken)) : null;
    if (!stored || stored.revokedAt || stored.userId !== userId) throw sessionInvalid();

    const user = await authRepository.findUserById(userId);
    if (!user || user.status !== "active") throw sessionInvalid();

    const { locations } = await resolveLocations(user, null);
    const location = locations.find((l) => l.id === locationId);
    if (!location) throw forbidden("LOCATION_NOT_ALLOWED", "You are not assigned to this location");

    await authRepository.setRefreshTokenLocation(stored.id, location.id);
    await auditService.record({
      action: "auth.location.selected",
      entityType: "location",
      entityId: location.id,
      actorId: user.id,
      locationId: location.id,
    });
    return {
      accessToken: signAccessToken(user.id, location.id),
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: toAuthUser(user),
      location,
      locations,
    };
  },

  logout: async (refreshToken: string | undefined) => {
    if (!refreshToken) return;
    const stored = await authRepository.findRefreshToken(hashToken(refreshToken));
    if (!stored) return;
    await authRepository.revokeTokenFamily(stored.familyId);
    await auditService.record({ action: "auth.logout", entityType: "user", entityId: stored.userId, actorId: stored.userId });
  },

  // Signs out every other session, then starts a fresh one for the current device.
  changePassword: async (
    userId: string,
    currentPassword: string,
    newPassword: string,
    meta: SessionMeta,
    currentLocationId: string | null,
  ): Promise<SessionResult> => {
    const user = await authRepository.findUserById(userId);
    if (!user) throw sessionInvalid();

    if (!(await verifyPassword(user.passwordHash, currentPassword))) {
      throw badRequest("INVALID_CURRENT_PASSWORD", "Current password is incorrect");
    }
    if (currentPassword === newPassword) {
      throw badRequest("PASSWORD_REUSED", "New password must be different from the current password");
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.$transaction(async (tx) => {
      await authRepository.updatePassword(user.id, passwordHash, false, tx);
      await authRepository.revokeAllUserTokens(user.id, tx);
      await auditService.record({ action: "auth.password.changed", entityType: "user", entityId: user.id }, tx);
    });

    return startSession({ ...user, mustChangePassword: false }, meta, currentLocationId);
  },

  // Returns null when the user no longer exists, is not active, or changed their
  // password after the access token was issued.
  getAuthUser: async (userId: string, tokenIssuedAt: number): Promise<AuthUser | null> => {
    const user = await authRepository.findUserById(userId);
    if (!user || user.status !== "active") return null;
    if (user.passwordChangedAt && Math.floor(user.passwordChangedAt.getTime() / 1000) > tokenIssuedAt) return null;
    return toAuthUser(user);
  },

  // The location carried by an access token, if it is still active.
  getSessionLocation: async (locationId: string | null): Promise<SessionLocation | null> => {
    if (!locationId) return null;
    return settingsRepository.findActiveSessionLocation(locationId);
  },
};
