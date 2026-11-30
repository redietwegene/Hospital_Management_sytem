import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export type BedStatus = "available" | "occupied" | "cleaning" | "maintenance";

export interface Bed {
  id: string;
  wardId: string;
  code: string;
  status: BedStatus;
  isActive: boolean;
  admissions?: Admission[];
}

export interface Ward {
  id: string;
  facilityId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  beds: Bed[];
}

export interface Admission {
  id: string;
  visitId: string;
  patientId: string;
  bedId: string | null;
  admittedAt: string;
  dischargedAt: string | null;
  notes: string | null;
  patient?: any;
  visit?: any;
}

// `enabled: false` for pages that only offer wards as an option to users who may not read them.
export const useWards = (enabled = true) =>
  useQuery({
    queryKey: ["inpatient", "wards"],
    queryFn: () => api.get<Ward[]>("/inpatient/wards"),
    refetchInterval: 15_000,
    enabled,
  });

export const useAdmitPatient = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { visitId: string; bedId?: string; notes?: string }) =>
      api.post<Admission>("/inpatient/admit", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inpatient"] }),
  });
};

export const useTransferPatient = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { bedId: string; notes?: string } }) =>
      api.post<Admission>(`/inpatient/admissions/${id}/transfer`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inpatient"] }),
  });
};

export const useDischargePatient = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { notes?: string } }) =>
      api.post<Admission>(`/inpatient/admissions/${id}/discharge`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inpatient"] }),
  });
};

export const useUpdateBedStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: BedStatus }) =>
      api.patch<Bed>(`/inpatient/beds/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inpatient"] }),
  });
};
