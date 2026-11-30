import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export type AppointmentStatus = "scheduled" | "checked_in" | "cancelled" | "no_show";

export interface Appointment {
  id: string;
  patientId: string | null;
  patientName: string | null;
  patientPhone: string | null;
  facilityId: string;
  providerId: string | null;
  specialtyId: string | null;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  visitId: string | null;
  patient: any | null;
  provider: any | null;
  specialty: any | null;
}

export const useAppointments = (startDate: string, endDate: string) =>
  useQuery({
    queryKey: ["appointments", { startDate, endDate }],
    queryFn: () => api.get<Appointment[]>(`/appointments?startDate=${startDate}&endDate=${endDate}`),
  });

export const useCreateAppointment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<Appointment>("/appointments", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
};

export const useUpdateAppointmentStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, visitId }: { id: string, status: AppointmentStatus, visitId?: string }) => 
      api.patch<Appointment>(`/appointments/${id}/status`, { status, visitId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
};
