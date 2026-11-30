import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { PatientSummary, TriageAssessment, TriageCategory, VisitStatus, VisitType } from "../../types/api";

// ─── Types ───

export type OrderCategory = "laboratory" | "imaging";
export type OrderPriority = "routine" | "urgent";
export type OrderItemStatus = "ordered" | "collected" | "resulted" | "verified" | "cancelled";
export type DiagnosisCertainty = "provisional" | "confirmed";
export type ResultFlag = "low" | "high" | "abnormal";

export interface TestParameter {
  code: string;
  name: string;
  unit?: string | null;
  kind: "number" | "text" | "choice";
  low?: number | null;
  high?: number | null;
  options?: string[];
  abnormal?: string[];
}

export interface OrderableTest {
  id: string;
  code: string;
  name: string;
  category: OrderCategory;
  specimen: string | null;
  modality: string | null;
  parameters: TestParameter[];
  isActive: boolean;
  // Null for staff without a billing privilege.
  billableService: { id: string; priceMinor: number; isActive: boolean } | null;
}

export interface PerformLocation {
  id: string;
  name: string;
}

export interface OrderPayment {
  laboratory: boolean;
  imaging: boolean;
}

export interface TestCatalog {
  currency: string;
  tests: OrderableTest[];
  performLocations: Record<OrderCategory, PerformLocation[]>;
  payBefore: OrderPayment;
}

type ItemTest = Pick<OrderableTest, "id" | "code" | "name" | "category" | "specimen" | "modality" | "parameters">;

export interface OrderItemView {
  id: string;
  orderId: string;
  category: OrderCategory;
  status: OrderItemStatus;
  test: ItemTest;
  // Only filled once verified.
  results: Record<string, string> | null;
  flags: Record<string, ResultFlag> | null;
  resultComment: string | null;
  findings: string | null;
  impression: string | null;
  collectedAt: string | null;
  resultedAt: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  cancelReason: string | null;
  awaitingPayment: boolean;
  // Amounts only for staff with a billing privilege.
  charge: { status: string; amountMinor?: number; currency?: string } | null;
}

export interface ClinicalOrder {
  id: string;
  priority: OrderPriority;
  clinicalNote: string | null;
  createdAt: string;
  returnedAt: string | null;
  orderedById: string;
  orderedByName: string | null;
  items: OrderItemView[];
}

export interface ClinicalNote {
  id: string;
  authorId: string;
  authorName: string | null;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
  updatedAt: string;
}

export interface Diagnosis {
  id: string;
  code: string | null;
  title: string;
  certainty: DiagnosisCertainty;
  isPrimary: boolean;
  diagnosedByName: string | null;
  createdAt: string;
}

export interface Chart {
  visit: {
    id: string;
    type: VisitType;
    status: VisitStatus;
    paymentMode: string;
    triageCategory: TriageCategory | null;
    startedAt: string;
    endedAt: string | null;
  };
  patient: PatientSummary;
  triage: TriageAssessment | null;
  notes: ClinicalNote[];
  diagnoses: Diagnosis[];
  orders: ClinicalOrder[];
  history: {
    id: string;
    type: VisitType;
    status: VisitStatus;
    startedAt: string;
    diagnoses: Pick<Diagnosis, "id" | "code" | "title" | "certainty" | "isPrimary">[];
  }[];
}

export interface DiagnosisCode {
  code: string;
  title: string;
  system: string;
}

export interface WorklistItem {
  id: string;
  orderId: string;
  visitId: string;
  patientId: string;
  category: OrderCategory;
  status: OrderItemStatus;
  test: ItemTest;
  results: Record<string, string> | null;
  flags: Record<string, ResultFlag> | null;
  resultComment: string | null;
  findings: string | null;
  impression: string | null;
  collectedAt: string | null;
  resultedAt: string | null;
  verifiedAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  awaitingPayment: boolean;
  patient: PatientSummary | null;
  visit: {
    type: VisitType;
    status: VisitStatus;
    triageCategory: TriageCategory | null;
  } | null;
  order: {
    id: string;
    priority: OrderPriority;
    clinicalNote: string | null;
    orderedById: string;
    createdAt: string;
  };
}

export interface NoteInput {
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
}

export interface TestInput {
  code?: string;
  name?: string;
  category?: OrderCategory;
  specimen?: string | null;
  modality?: string | null;
  parameters?: TestParameter[];
  priceMinor?: number;
  isActive?: boolean;
}

// ─── Labels ───

export const CATEGORY_LABELS: Record<OrderCategory, string> = {
  laboratory: "Laboratory",
  imaging: "Imaging",
};

export const ITEM_STATUS: Record<OrderItemStatus, { label: string; color: "default" | "info" | "warning" | "success" | "error" }> = {
  ordered: { label: "Ordered", color: "default" },
  collected: { label: "In progress", color: "info" },
  resulted: { label: "Awaiting verification", color: "warning" },
  verified: { label: "Result ready", color: "success" },
  cancelled: { label: "Cancelled", color: "error" },
};

export const FLAG_LABELS: Record<ResultFlag, string> = {
  low: "L",
  high: "H",
  abnormal: "!",
};

export const rangeLabel = (p: TestParameter) =>
  p.low != null && p.high != null ? `${p.low}–${p.high}` : p.low != null ? `≥ ${p.low}` : p.high != null ? `≤ ${p.high}` : "";

// Same rule as the server, to show flags while typing.
export const flagFor = (p: TestParameter, raw: string | undefined): ResultFlag | null => {
  const value = raw?.trim();
  if (!value) return null;
  if (p.kind === "number") {
    const n = Number(value);
    if (Number.isNaN(n)) return null;
    if (p.low != null && n < p.low) return "low";
    if (p.high != null && n > p.high) return "high";
    return null;
  }
  if (p.kind === "choice" && p.abnormal?.some((a) => a.toLowerCase() === value.toLowerCase())) return "abnormal";
  return null;
};

// ─── Consultation ───

export const useChart = (visitId: string | undefined) =>
  useQuery({
    queryKey: ["chart", visitId],
    queryFn: () => api.get<Chart>(`/visits/${visitId}/chart`),
    enabled: !!visitId,
    // Results arrive from the lab while the page is open.
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

const useInvalidateChart = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["chart"] }),
      queryClient.invalidateQueries({ queryKey: ["queue"] }),
      queryClient.invalidateQueries({ queryKey: ["worklist"] }),
      queryClient.invalidateQueries({ queryKey: ["billing"] }),
    ]);
};

export const useSaveNote = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ visitId, input }: { visitId: string; input: NoteInput }) =>
      api.put<ClinicalNote>(`/visits/${visitId}/notes/mine`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chart"] }),
  });
};

export const useDiagnosisSearch = (q: string) =>
  useQuery({
    queryKey: ["diagnosis-codes", q],
    queryFn: () => api.get<DiagnosisCode[]>("/diagnosis-codes", { q }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });

export const useDiagnosisMutations = () => {
  const invalidate = useInvalidateChart();
  return {
    add: useMutation({
      mutationFn: ({
        visitId,
        ...body
      }: {
        visitId: string;
        code?: string;
        title?: string;
        certainty: DiagnosisCertainty;
        isPrimary?: boolean;
      }) => api.post<Diagnosis>(`/visits/${visitId}/diagnoses`, body),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string; certainty?: DiagnosisCertainty; isPrimary?: boolean }) =>
        api.patch<Diagnosis>(`/diagnoses/${id}`, body),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete(`/diagnoses/${id}`),
      onSuccess: invalidate,
    }),
  };
};

// ─── Tests ───

export const useTestCatalog = (includeInactive = false) =>
  useQuery({
    queryKey: ["tests", includeInactive],
    queryFn: () => api.get<TestCatalog>("/orderable-tests", { includeInactive }),
  });

export const useSaveTest = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TestInput }) =>
      id ? api.patch<OrderableTest>(`/orderable-tests/${id}`, input) : api.post<OrderableTest>("/orderable-tests", input),
    onSuccess: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: ["tests"] }), queryClient.invalidateQueries({ queryKey: ["billing"] })]),
  });
};

export const useOrderPayment = () =>
  useQuery({
    queryKey: ["tests", "payment"],
    queryFn: () => api.get<OrderPayment>("/billing/order-payment"),
  });

export const useSetOrderPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OrderPayment) => api.put<OrderPayment>("/billing/order-payment", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tests"] }),
  });
};

export interface PlaceOrderInput {
  testIds: string[];
  priority: OrderPriority;
  clinicalNote?: string;
  performLocations: Partial<Record<OrderCategory, string>>;
  completeEntryId?: string;
}

export const usePlaceOrder = () => {
  const invalidate = useInvalidateChart();
  return useMutation({
    mutationFn: ({ visitId, input }: { visitId: string; input: PlaceOrderInput }) =>
      api.post<ClinicalOrder & { sentTo: string[] }>(`/visits/${visitId}/orders`, input),
    onSuccess: invalidate,
  });
};

// ─── Lab / radiology work ───

export const useWorklist = (locationId: string | undefined, category: OrderCategory, view: "active" | "done") =>
  useQuery({
    queryKey: ["worklist", locationId, category, view],
    queryFn: () => api.get<WorklistItem[]>("/diagnostics/worklist", { category, view }),
    enabled: !!locationId,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

export interface ResultsInput {
  results?: Record<string, string>;
  comment?: string | null;
  findings?: string | null;
  impression?: string | null;
  verify: boolean;
}

export const useItemActions = () => {
  const invalidate = useInvalidateChart();
  return {
    collect: useMutation({
      mutationFn: (id: string) => api.post<WorklistItem>(`/order-items/${id}/collect`),
      onSuccess: invalidate,
    }),
    results: useMutation({
      mutationFn: ({ id, input }: { id: string; input: ResultsInput }) => api.put<WorklistItem>(`/order-items/${id}/results`, input),
      onSuccess: invalidate,
    }),
    verify: useMutation({
      mutationFn: (id: string) => api.post<WorklistItem>(`/order-items/${id}/verify`),
      onSuccess: invalidate,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post<WorklistItem>(`/order-items/${id}/cancel`, { reason }),
      onSuccess: invalidate,
    }),
  };
};
