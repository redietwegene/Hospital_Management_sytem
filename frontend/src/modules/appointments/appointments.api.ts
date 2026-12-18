import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Destination, QueueItem, VisitType } from "../../types/api";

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

export interface AppointmentCheckInInput {
  patientId: string;
  type: VisitType;
  paymentMode: "cash" | "insurance" | "credit" | "free";
  destination: Destination;
}

// The patient arrived: one call opens the visit, queues them and marks the booking checked in.
export const useCheckInAppointment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AppointmentCheckInInput }) =>
      api.post<{ visit: { id: string }; entry: QueueItem }>(`/appointments/${id}/check-in`, input),
    onSuccess: () =>
      Promise.all(["appointments", "queue", "visits", "patients"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
};

export const useUpdateAppointmentStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: Exclude<AppointmentStatus, "checked_in"> }) =>
      api.patch<Appointment>(`/appointments/${id}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
};
