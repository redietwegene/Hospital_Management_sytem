import { createContext, useContext } from "react";
import type { AuthUser, Session, SessionLocation } from "../../types/api";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  // Where the user is working now (null until chosen, or for back-office users).
  location: SessionLocation | null;
  // Login locations the user may choose from.
  locations: SessionLocation[];
  // True when the user must pick a location before using the app.
  locationRequired: boolean;
  login: (username: string, password: string) => Promise<Session>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  selectLocation: (locationId: string) => Promise<void>;
  // True when the user holds every listed permission.
  can: (...permissions: string[]) => boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
};
