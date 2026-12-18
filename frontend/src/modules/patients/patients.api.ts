import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { DuplicateMatch, IdentifierType, PatientDetail, PatientSummary, PatientVisit, Sex } from "../../types/api";

export interface PatientInput {
  givenName: string;
  middleName: string | null;
  familyName: string;
  phone: string;
  sex: Sex;
  birthDate: string | null;
  estimatedAge: { years: number; months: number } | null;
  email: string | null;
  addressLine: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  occupation: string | null;
  notes: string | null;
  smsOptOut?: boolean;
  identifiers: { typeId: string; value: string }[];
  contacts: { name: string; relationship: string | null; phone: string | null }[];
}

export const usePatientSearch = (q: string, page: number, pageSize = 20) =>
  useQuery({
    queryKey: ["patients", "search", q, page, pageSize],
    queryFn: () => api.getPage<PatientSummary>("/patients", { q: q || undefined, page, pageSize }),
    placeholderData: keepPreviousData,
  });

export const usePatientDuplicates = (input: { givenName: string; familyName: string; phone: string; excludeId?: string }) => {
  const enough =
    input.phone.replace(/\D/g, "").length >= 7 || (input.givenName.trim().length >= 2 && input.familyName.trim().length >= 2);
  return useQuery({
    queryKey: ["patients", "duplicates", input],
    queryFn: () => api.get<DuplicateMatch[]>("/patients/duplicates", input),
    enabled: enough,
    staleTime: 10_000,
  });
};

export const usePatient = (id: string | undefined) =>
  useQuery({ queryKey: ["patients", id], queryFn: () => api.get<PatientDetail>(`/patients/${id}`), enabled: !!id });

export const usePatientVisits = (id: string | undefined) =>
  useQuery({
    queryKey: ["patients", id, "visits"],
    queryFn: () => api.get<PatientVisit[]>(`/patients/${id}/visits`),
    enabled: !!id,
  });

export const useIdentifierTypes = () =>
  useQuery({
    queryKey: ["patient-identifier-types"],
    queryFn: () => api.get<IdentifierType[]>("/patient-identifier-types"),
    staleTime: Infinity,
  });

export const useSavePatient = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PatientInput }) =>
      id ? api.patch<PatientDetail>(`/patients/${id}`, input) : api.post<PatientDetail>("/patients", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["patients"] }),
  });
};

export const fullName = (p: { givenName: string; middleName?: string | null; familyName: string }) =>
  [p.givenName, p.middleName, p.familyName].filter(Boolean).join(" ");

const SEX_LABELS: Record<Sex, string> = { female: "Female", male: "Male", other: "Other", unknown: "Unknown" };
export const sexLabel = (sex: Sex) => SEX_LABELS[sex];

// "34 y", "~40 y", "8 m" style age, or "Age unknown".
export const ageLabel = (p: { birthDate: string | null; birthDateEstimated: boolean; ageYears: number | null }) => {
  if (!p.birthDate || p.ageYears == null) return "Age unknown";
  const prefix = p.birthDateEstimated ? "~" : "";
  if (p.ageYears >= 2) return `${prefix}${p.ageYears} y`;
  const birth = new Date(p.birthDate);
  const now = new Date();
  const months = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth() - (now.getDate() < birth.getDate() ? 1 : 0);
  return `${prefix}${Math.max(months, 0)} m`;
};
