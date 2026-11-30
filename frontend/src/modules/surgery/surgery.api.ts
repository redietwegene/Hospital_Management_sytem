import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export interface OperatingTheatre {
  id: string;
  name: string;
  isActive: boolean;
}

export interface SurgeryRecord {
  id: string;
  visitId: string;
  patientId: string;
  theatreId: string;
  primarySurgeonId: string | null;
  anesthesiologistId: string | null;
  status: "scheduled" | "in_progress" | "recovery" | "completed" | "cancelled";
  scheduledTime: string;
  startTime: string | null;
  endTime: string | null;
  preOpDiagnosis: string | null;
  postOpDiagnosis: string | null;
  operationPerformed: string | null;
  surgeonNotes: string | null;
  anesthesiaNotes: string | null;
  patient: any;
  theatre: OperatingTheatre;
  primarySurgeon: any;
  anesthesiologist: any;
}

export const useTheatres = () =>
  useQuery({
    queryKey: ["surgery", "theatres"],
    queryFn: () => api.get<OperatingTheatre[]>("/surgery/theatres"),
  });

export const useCreateTheatre = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string }) => api.post<OperatingTheatre>("/surgery/theatres", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["surgery", "theatres"] }),
  });
};

export const useSurgeries = () =>
  useQuery({
    queryKey: ["surgery", "records"],
    queryFn: () => api.get<SurgeryRecord[]>("/surgery/records"),
  });

export const useScheduleSurgery = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<SurgeryRecord>("/surgery/records", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["surgery", "records"] }),
  });
};

export const useUpdateSurgeryStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: any) => api.patch<SurgeryRecord>(`/surgery/records/${id}/status`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["surgery", "records"] }),
  });
};
