import { Alert } from "@mui/material";
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { Loading } from "../../components/common/QueryState";
import { useAuth } from "../../modules/auth/auth-context";

interface RequireAuthProps {
  // Routes reachable before the forced password change (the change-password screen itself).
  allowPasswordChange?: boolean;
  // Routes reachable before a location is chosen (the picker, change password).
  allowWithoutLocation?: boolean;
}

// Signed-in users only. Sends users to change their password, then to choose a location, first.
export const RequireAuth = ({ allowPasswordChange = false, allowWithoutLocation = false }: RequireAuthProps) => {
  const { status, user, locationRequired } = useAuth();
  const location = useLocation();

  if (status === "loading") return <Loading />;
  if (status === "anonymous") return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user?.mustChangePassword && !allowPasswordChange) return <Navigate to="/change-password" replace />;
  if (locationRequired && !allowWithoutLocation) {
    return <Navigate to="/select-location" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
};

// Hides a page from users without the permission. The API enforces the same rule.
// `any`: one of the permissions is enough (for pages several roles use for different things).
export const RequirePermission = ({
  permissions,
  any = false,
  children,
}: {
  permissions: string[];
  any?: boolean;
  children: ReactNode;
}) => {
  const { can } = useAuth();
  const allowed = any ? permissions.some((p) => can(p)) : can(...permissions);
  if (!allowed) return <Alert severity="warning">You do not have permission to view this page.</Alert>;
  return children;
};
