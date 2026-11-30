import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { AuditLog } from "../../types/api";

export interface AuditQuery {
  page: number;
  pageSize: number;
  action?: string;
  from?: string;
  to?: string;
}

export const useAuditLogs = (query: AuditQuery, enabled = true) =>
  useQuery({
    queryKey: ["audit-logs", query],
    queryFn: () => api.getPage<AuditLog>("/audit-logs", { ...query }),
    placeholderData: keepPreviousData,
    enabled,
  });

const ACTION_LABELS: Record<string, string> = {
  "auth.login.succeeded": "Signed in",
  "auth.login.failed": "Failed sign-in",
  "auth.logout": "Signed out",
  "auth.password.changed": "Changed password",
  "auth.refresh.reuse_detected": "Session token reuse detected",
  "user.created": "Created user",
  "user.updated": "Updated user",
  "user.password.reset": "Reset password",
  "role.created": "Created role",
  "role.updated": "Updated role",
  "role.deleted": "Deleted role",
};

export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;

// Actions an administrator should notice.
export const isWarningAction = (action: string) =>
  action === "auth.login.failed" || action === "auth.refresh.reuse_detected";

export const actorName = (log: AuditLog) => {
  if (log.actor) return `${log.actor.givenName} ${log.actor.familyName}`;
  const username = log.metadata?.username;
  return typeof username === "string" ? `${username} (unknown)` : "System";
};
