import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNotify } from "../../components/common/notifier-context";
import { onSessionEnded, onSessionRefreshed, refreshSession, setAccessToken } from "../../services/http/client";
import type { Session } from "../../types/api";
import { authApi } from "./auth.api";
import { AuthContext, type AuthContextValue, type AuthStatus } from "./auth-context";

// Restores the session from the refresh cookie once per page load
// (React StrictMode mounts effects twice in development).
let restoreOnce: Promise<Session | null> | null = null;

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<Session | null>(null);
  // Who this tab currently shows, readable from the refresh listener without stale closures.
  const userIdRef = useRef<string | null>(null);

  const applySession = useCallback((next: Session | null) => {
    setAccessToken(next?.accessToken ?? null);
    userIdRef.current = next?.user.id ?? null;
    setSession(next);
    setStatus(next ? "authenticated" : "anonymous");
  }, []);

  const endSession = useCallback(() => {
    applySession(null);
    queryClient.clear();
  }, [applySession, queryClient]);

  useEffect(() => {
    restoreOnce ??= refreshSession().catch(() => null);
    restoreOnce.then(applySession);
    onSessionEnded(endSession);
    // Keep this tab in step with the shared sign-in (roles, location — or a different person).
    onSessionRefreshed((next) => {
      if (userIdRef.current && userIdRef.current !== next.user.id) {
        queryClient.clear();
        notify(`This browser is now signed in as ${next.user.givenName} ${next.user.familyName} (signed in from another tab).`, "warning");
      }
      applySession(next);
    });
  }, [applySession, endSession, queryClient, notify]);

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    return {
      status,
      user,
      location: session?.location ?? null,
      locations: session?.locations ?? [],
      locationRequired: !!session && !session.location && session.locations.length > 0,
      login: async (username, password) => {
        const next = await authApi.login(username, password);
        applySession(next);
        return next;
      },
      logout: async () => {
        try {
          await authApi.logout();
        } finally {
          restoreOnce = null;
          endSession();
        }
      },
      changePassword: async (currentPassword, newPassword) => {
        applySession(await authApi.changePassword(currentPassword, newPassword));
      },
      selectLocation: async (locationId) => {
        applySession(await authApi.selectLocation(locationId));
        // Queues and worklists depend on the location.
        await queryClient.invalidateQueries();
      },
      can: (...permissions) => !!user && permissions.every((p) => user.permissions.includes(p)),
    };
  }, [status, session, applySession, endSession, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
