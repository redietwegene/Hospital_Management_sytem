import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Facility, Location, Specialty } from "../../types/api";

export type FacilityInput = Omit<Facility, "id">;
export type LocationInput = Omit<Location, "id" | "facilityId"> & { facilityId?: string };

export const useFacilities = () => useQuery({ queryKey: ["facilities"], queryFn: () => api.get<Facility[]>("/facilities") });

export const useLocations = (facilityId?: string, includeInactive = false) =>
  useQuery({
    queryKey: ["locations", facilityId ?? "all", includeInactive],
    queryFn: () => api.get<Location[]>("/locations", { facilityId, includeInactive }),
  });

export const useSpecialties = () =>
  useQuery({ queryKey: ["specialties"], queryFn: () => api.get<Specialty[]>("/specialties") });

export const useSaveSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<Pick<Specialty, "code" | "name" | "isActive">> }) =>
      id ? api.patch<Specialty>(`/specialties/${id}`, input) : api.post<Specialty>("/specialties", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};

export const useSaveFacility = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<FacilityInput> }) =>
      id ? api.patch<Facility>(`/facilities/${id}`, input) : api.post<Facility>("/facilities", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["facilities"] }),
  });
};

export const useSaveLocation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<LocationInput> }) =>
      id ? api.patch<Location>(`/locations/${id}`, input) : api.post<Location>("/locations", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["locations"] }),
  });
};
