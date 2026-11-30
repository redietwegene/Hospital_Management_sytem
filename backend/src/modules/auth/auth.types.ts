import { PermissionKey } from "../../config/permissions.js";
import { SessionLocation } from "../settings/settings.types.js";

export interface AuthUserRole {
  id: string;
  name: string;
}

// The authenticated user attached to `req.user`.
export interface AuthUser {
  id: string;
  username: string;
  givenName: string;
  familyName: string;
  email: string | null;
  locale: string | null;
  mustChangePassword: boolean;
  roles: AuthUserRole[];
  permissions: PermissionKey[];
}

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

export interface SessionTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export interface SessionResult extends SessionTokens {
  user: AuthUser;
  // Where the user is working now; null until chosen (or when they have no login locations).
  location: SessionLocation | null;
  // Login locations the user may choose from.
  locations: SessionLocation[];
}

export type { SessionLocation };
