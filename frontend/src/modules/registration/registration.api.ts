import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Destination, Destinations, LocationService, QueueItem, TriageCategory, VisitDetail, VisitType } from "../../types/api";

export const useQueue = (locationId: string | undefined, service?: LocationService) =>
  useQuery({
    queryKey: ["queue", locationId, service ?? "all"],
    queryFn: () => api.get<QueueItem[]>("/queue", { service }),
    enabled: !!locationId,
    // Other desks add patients all the time.
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

export const useDestinations = (locationId: string | undefined, patientId?: string, specialtyId?: string) =>
  useQuery({
    queryKey: ["destinations", locationId, patientId ?? null, specialtyId ?? null],
    queryFn: () => api.get<Destinations>("/visits/destinations", { patientId, specialtyId }),
    enabled: !!locationId,
    placeholderData: keepPreviousData,
  });

export const useVisit = (id: string | undefined) =>
  useQuery({ queryKey: ["visits", id], queryFn: () => api.get<VisitDetail>(`/visits/${id}`), enabled: !!id });

const useInvalidateWork = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["queue"] }),
      queryClient.invalidateQueries({ queryKey: ["visits"] }),
      queryClient.invalidateQueries({ queryKey: ["patients"] }),
    ]);
};

export const useCheckIn = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: (input: { patientId: string; type: VisitType; paymentMode: "cash" | "insurance" | "credit" | "free"; destination: Destination }) =>
      api.post<{ visit: { id: string }; entry: QueueItem }>("/visits", input),
    onSuccess: invalidate,
  });
};

export const useEmergencyAdmit = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: (input: {
      patientId?: string;
      newPatient?: { givenName?: string; familyName?: string; phone?: string; sex: string; estimatedAgeYears?: number };
    }) => api.post<{ visit: { id: string }; entry: QueueItem }>("/visits/emergency", input),
    onSuccess: invalidate,
  });
};

// Whether the current location can receive emergency patients.
export const receivesEmergencies = (services: LocationService[] | undefined) =>
  !!services && (services.includes("emergency") || services.includes("triage"));

export type QueueAction = "call" | "start" | "requeue";

export const useQueueAction = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: ({ entryId, action }: { entryId: string; action: QueueAction }) =>
      api.post<QueueItem>(`/queue-entries/${entryId}/${action}`),
    onSuccess: invalidate,
  });
};

export const useCompleteEntry = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: ({ entryId, next, endVisit }: { entryId: string; next?: Destination; endVisit: boolean }) =>
      api.post(`/queue-entries/${entryId}/complete`, { next, endVisit }),
    onSuccess: invalidate,
  });
};

export const useCancelEntry = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: ({ entryId, reason }: { entryId: string; reason: string }) =>
      api.post(`/queue-entries/${entryId}/cancel`, { reason }),
    onSuccess: invalidate,
  });
};

export const useEndVisit = () => {
  const invalidate = useInvalidateWork();
  return useMutation({
    mutationFn: ({ visitId, status }: { visitId: string; status: "completed" | "cancelled" }) =>
      api.post<VisitDetail>(`/visits/${visitId}/end`, { status }),
    onSuccess: invalidate,
  });
};

// Display for triage categories, most urgent first. Hospitals using a national scale
// (ESI, SATS, …) can rename these later.
export const TRIAGE_CATEGORIES: { key: TriageCategory; label: string; color: "error" | "warning" | "success" | "info"; hint: string }[] = [
  { key: "emergency", label: "Emergency", color: "error", hint: "Life-threatening, see immediately" },
  { key: "urgent", label: "Urgent", color: "warning", hint: "See within about 30 minutes" },
  { key: "standard", label: "Standard", color: "success", hint: "Stable, can wait" },
  { key: "non_urgent", label: "Non-urgent", color: "info", hint: "Minor problem" },
];

export const triageInfo = (category: TriageCategory | null) => TRIAGE_CATEGORIES.find((c) => c.key === category);

// "5 min", "1 h 20 min"
export const waitLabel = (fromIso: string, now = Date.now()) => {
  const minutes = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
