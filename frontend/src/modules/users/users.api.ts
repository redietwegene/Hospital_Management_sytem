import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Profession, StaffUser, UserStatus } from "../../types/api";

export const STATUS_LABELS: Record<UserStatus, string> = { active: "Active", inactive: "Inactive", locked: "Locked" };

export const PROFESSIONS: { key: Profession; label: string }[] = [
  { key: "doctor", label: "Doctor" },
  { key: "health_officer", label: "Health officer / clinical officer" },
  { key: "nurse", label: "Nurse" },
  { key: "midwife", label: "Midwife" },
  { key: "anesthetist", label: "Anesthetist" },
  { key: "pharmacist", label: "Pharmacist" },
  { key: "lab_technologist", label: "Laboratory technologist" },
  { key: "radiographer", label: "Radiographer" },
  { key: "dentist", label: "Dentist" },
  { key: "physiotherapist", label: "Physiotherapist" },
  { key: "nutritionist", label: "Nutritionist" },
  { key: "psychologist", label: "Psychologist" },
  { key: "other", label: "Other clinician" },
];

export const professionLabel = (profession: Profession | null) =>
  PROFESSIONS.find((p) => p.key === profession)?.label ?? null;

export interface StaffQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: UserStatus;
  roleId?: string;
  profession?: Profession;
}

export interface StaffInput {
  username?: string;
  email: string | null;
  givenName: string;
  familyName: string;
  title: string | null;
  phone: string | null;
  temporaryPassword?: string;
  status?: UserStatus;
  roleIds: string[];
  locationIds: string[];
  allLocations: boolean;
  extraPermissions: string[];
  profession: Profession | null;
  specialtyId: string | null;
  licenseNumber: string | null;
  qualification: string | null;
}

export const useStaff = (query: StaffQuery, enabled = true) =>
  useQuery({
    queryKey: ["users", query],
    queryFn: () => api.getPage<StaffUser>("/users", { ...query }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useStaffMember = (id: string | undefined) =>
  useQuery({ queryKey: ["users", id], queryFn: () => api.get<StaffUser>(`/users/${id}`), enabled: !!id });

export const useSaveStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: StaffInput }) =>
      id ? api.patch<StaffUser>(`/users/${id}`, input) : api.post<StaffUser>("/users", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });
};

export const useResetPassword = () =>
  useMutation({
    mutationFn: ({ id, temporaryPassword }: { id: string; temporaryPassword: string }) =>
      api.post<void>(`/users/${id}/reset-password`, { temporaryPassword }),
  });

// Readable temporary password that satisfies the policy (letters and digits, 12 characters).
// Look-alike characters (0/O, 1/l/I) are left out so it can be read aloud or copied by hand.
export const generateTemporaryPassword = () => {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const randomIndex = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0] % max;
  const pick = (set: string) => set[randomIndex(set.length)];

  const chars = [pick(letters), pick(digits), ...Array.from({ length: 10 }, () => pick(letters + digits))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};
