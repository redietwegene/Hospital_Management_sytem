import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export interface Gateway {
  mode: "off" | "test" | "http";
  method: "GET" | "POST";
  url: string;
  bodyFormat: "json" | "form";
  body: string;
  // Values are never sent back: hasValue says whether one is saved.
  headers: { name: string; value: string; hasValue?: boolean }[];
  hasApiKey: boolean;
  senderId: string;
  countryCode: string;
  successContains: string;
}
export type GatewayInput = Omit<Gateway, "hasApiKey" | "headers"> & { headers: { name: string; value: string }[]; apiKey?: string | null };

export type TemplateType = "appointment_booked" | "appointment_reminder" | "results_ready";
export type Templates = Record<TemplateType, { enabled: boolean; text: string }>;

export type SmsStatus = "queued" | "sent" | "failed" | "skipped";
export interface SmsMessage {
  id: string;
  type: TemplateType | "test";
  to: string;
  message: string;
  status: SmsStatus;
  attempts: number;
  lastError: string | null;
  skipReason: string | null;
  sendAfter: string;
  sentAt: string | null;
  createdAt: string;
  patient: { id: string; mrn: string; givenName: string; familyName: string } | null;
}

const base = "/notifications/sms";
const useInvalidate = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["sms"] });
};

export const useGateway = () => useQuery({ queryKey: ["sms", "gateway"], queryFn: () => api.get<Gateway>(`${base}/gateway`) });
export const useTemplates = () => useQuery({ queryKey: ["sms", "templates"], queryFn: () => api.get<Templates>(`${base}/templates`) });
export const useOutbox = (status?: SmsStatus) =>
  useQuery({ queryKey: ["sms", "outbox", status], queryFn: () => api.get<SmsMessage[]>(`${base}/outbox`, { status }), refetchInterval: 15_000 });

export const useSaveGateway = () => {
  const onSuccess = useInvalidate();
  return useMutation({ mutationFn: (input: GatewayInput) => api.put<Gateway>(`${base}/gateway`, input), onSuccess });
};
export const useSaveTemplates = () => {
  const onSuccess = useInvalidate();
  return useMutation({ mutationFn: (input: Templates) => api.put<Templates>(`${base}/templates`, input), onSuccess });
};
export const useSendTest = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: (input: { to: string; message?: string }) => api.post<{ ok: boolean; error?: string; response?: string; to: string }>(`${base}/test`, input),
    onSuccess,
  });
};
export const useRetrySms = () => {
  const onSuccess = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.post<SmsMessage>(`${base}/outbox/${id}/retry`), onSuccess });
};

export const TEMPLATE_LABELS: Record<TemplateType, { title: string; when: string }> = {
  appointment_booked: { title: "Appointment booked", when: "Sent when reception books an appointment." },
  appointment_reminder: { title: "Appointment reminder", when: "Sent at 08:00 the day before. Withdrawn if the appointment is cancelled, missed or checked in." },
  results_ready: { title: "Results ready", when: "Sent once all tests of an order are released. Never include test names or results." },
};
export const PLACEHOLDERS = ["{patientName}", "{facility}", "{facilityPhone}", "{date}", "{time}"];
