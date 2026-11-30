import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { PermissionModule, Role, RoleInput, RoleTemplate } from "../../types/api";

const keys = {
  roles: ["roles"] as const,
  role: (id: string) => ["roles", id] as const,
  permissions: ["permissions"] as const,
  templates: ["role-templates"] as const,
};

export const useRoles = () => useQuery({ queryKey: keys.roles, queryFn: () => api.get<Role[]>("/roles") });

export const useRole = (id: string | undefined) =>
  useQuery({ queryKey: keys.role(id ?? ""), queryFn: () => api.get<Role>(`/roles/${id}`), enabled: !!id });

// The catalog only changes with an application update.
export const usePermissionCatalog = () =>
  useQuery({
    queryKey: keys.permissions,
    queryFn: () => api.get<PermissionModule[]>("/permissions"),
    staleTime: Infinity,
  });

export const useRoleTemplates = () =>
  useQuery({ queryKey: keys.templates, queryFn: () => api.get<RoleTemplate[]>("/role-templates"), staleTime: Infinity });

export const useSaveRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: RoleInput }) =>
      id ? api.patch<Role>(`/roles/${id}`, input) : api.post<Role>("/roles", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.roles }),
  });
};

export const useDeleteRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/roles/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.roles }),
  });
};
