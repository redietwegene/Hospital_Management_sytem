import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export interface Ambulance {
  id: string;
  facilityId: string;
  vehicleNumber: string;
  model: string | null;
  status: "available" | "dispatched" | "maintenance";
}

export interface AmbulanceDispatch {
  id: string;
  ambulanceId: string;
  driverId: string | null;
  pickupLocation: string;
  patientName: string | null;
  emergencyDetails: string | null;
  status: "en_route" | "arrived" | "completed" | "cancelled";
  dispatchTime: string;
  arrivalTime: string | null;
  ambulance: Ambulance;
  driver: any;
}

export const useAmbulances = () =>
  useQuery({
    queryKey: ["ambulance", "vehicles"],
    queryFn: () => api.get<Ambulance[]>("/ambulance/vehicles"),
  });

export const useCreateAmbulance = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { vehicleNumber: string; model?: string }) => api.post<Ambulance>("/ambulance/vehicles", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ambulance", "vehicles"] }),
  });
};

export const useDispatches = () =>
  useQuery({
    queryKey: ["ambulance", "dispatches"],
    queryFn: () => api.get<AmbulanceDispatch[]>("/ambulance/dispatches"),
  });

export const useDispatchAmbulance = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<AmbulanceDispatch>("/ambulance/dispatches", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ambulance", "dispatches"] });
      queryClient.invalidateQueries({ queryKey: ["ambulance", "vehicles"] });
    },
  });
};

export const useUpdateDispatchStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: any) => api.patch<AmbulanceDispatch>(`/ambulance/dispatches/${id}/status`, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ambulance", "dispatches"] });
      queryClient.invalidateQueries({ queryKey: ["ambulance", "vehicles"] });
    },
  });
};
