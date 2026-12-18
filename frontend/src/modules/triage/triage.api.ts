import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Destination, TriageAssessment, TriageCategory } from "../../types/api";

export interface VitalsInput {
  temperatureC: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  systolic: number | null;
  diastolic: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
  painScore: number | null;
}

export interface TriageInput {
  category: TriageCategory;
  chiefComplaint: string | null;
  notes: string | null;
  vitals: VitalsInput;
  queueEntryId?: string;
  next?: Destination;
  endVisit: boolean;
}

export const useRecordTriage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ visitId, input }: { visitId: string; input: TriageInput }) =>
      api.post<{ assessment: TriageAssessment; queue: { next: { awaitingPayment: boolean } | null } | null }>(`/visits/${visitId}/triage`, input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["queue"] }),
        queryClient.invalidateQueries({ queryKey: ["visits"] }),
      ]),
  });
};

type Flag = "low" | "high" | null;

// Adult reference ranges, used only to highlight values for a second look — not for diagnosis.
// Children have different normal ranges, so only temperature and SpO2 are flagged for them.
export const vitalFlag = (field: keyof VitalsInput, value: number | null, ageYears: number | null): Flag => {
  if (value == null) return null;
  const adult = ageYears == null || ageYears >= 15;
  const range = (low: number, high: number): Flag => (value < low ? "low" : value > high ? "high" : null);
  switch (field) {
    case "temperatureC":
      return range(35.5, 37.5);
    case "spo2":
      return value < 94 ? "low" : null;
    case "pulse":
      return adult ? range(60, 100) : null;
    case "respiratoryRate":
      return adult ? range(12, 20) : null;
    case "systolic":
      return adult ? range(90, 139) : null;
    case "diastolic":
      return adult ? range(60, 89) : null;
    case "painScore":
      return value >= 7 ? "high" : null;
    default:
      return null;
  }
};

export const bmi = (weightKg: number | null, heightCm: number | null) =>
  weightKg && heightCm ? Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10 : null;
