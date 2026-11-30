import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { LocationService, PatientSummary, VisitStatus, VisitType } from "../../types/api";

export type BillableCategory = "registration" | "consultation" | "laboratory" | "imaging" | "procedure" | "medicine" | "bed" | "other";
export type PaymentMethod = "cash" | "mobile_money" | "card" | "bank_transfer" | "other";
export type PaymentMode = "cash" | "insurance" | "credit" | "free";
export type ChargeStatus = "unpaid" | "paid" | "waived" | "cancelled";

export interface BillableService {
  id: string;
  code: string;
  name: string;
  category: BillableCategory;
  priceMinor: number;
  isActive: boolean;
}

export interface ChargeRule {
  id: string;
  service: LocationService;
  locationId: string | null;
  location: { id: string; name: string } | null;
  billableService: { id: string; code: string; name: string; priceMinor: number; isActive: boolean };
  payBefore: boolean;
  oncePerVisit: boolean;
  isActive: boolean;
}

export interface Charge {
  id: string;
  visitId: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
  amountMinor: number;
  currency: string;
  status: ChargeStatus;
  queueEntryId: string | null;
  waivedReason: string | null;
  createdAt: string;
  queueEntry: { id: string; service: LocationService; location: { id: string; name: string } } | null;
}

export interface UnpaidVisit {
  id: string;
  type: VisitType;
  status: VisitStatus;
  patient: PatientSummary;
  charges: Charge[];
  totalMinor: number;
  currency: string;
  holding: boolean;
  since: string;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  receivedAt: string;
  method: PaymentMethod;
  reference: string | null;
  amountMinor: number;
  tenderedMinor: number | null;
  changeMinor: number | null;
  currency: string;
  items: { id: string; description: string; quantity: number; unitPriceMinor: number; amountMinor: number }[];
  facility: { name: string; phone: string | null; addressLine1: string | null; city: string | null };
  patient: PatientSummary;
  cashier: string | null;
}

export interface RecentPayment {
  id: string;
  receiptNumber: string;
  amountMinor: number;
  currency: string;
  method: PaymentMethod;
  receivedAt: string;
  patient: PatientSummary;
}

export const CATEGORY_LABELS: Record<BillableCategory, string> = {
  registration: "Registration / card",
  consultation: "Consultation",
  laboratory: "Laboratory",
  imaging: "Imaging",
  procedure: "Procedure",
  medicine: "Medicine",
  bed: "Bed / ward",
  other: "Other",
};

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  mobile_money: "Mobile money",
  card: "Card",
  bank_transfer: "Bank transfer",
  other: "Other",
};

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: "Cash (pays at cashier)",
  insurance: "Insurance",
  credit: "Credit / company",
  free: "Free / exempted",
};

export const useBillableServices = (includeInactive = false) =>
  useQuery({
    queryKey: ["billing", "services", includeInactive],
    queryFn: () => api.get<{ currency: string; services: BillableService[] }>("/billing/services", { includeInactive }),
  });

export const useSaveBillableService = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<Omit<BillableService, "id">> }) =>
      id ? api.patch<BillableService>(`/billing/services/${id}`, input) : api.post<BillableService>("/billing/services", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["billing"] }),
  });
};

export const useChargeRules = () =>
  useQuery({ queryKey: ["billing", "rules"], queryFn: () => api.get<ChargeRule[]>("/billing/charge-rules") });

export const useChargeRuleMutations = () => {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["billing", "rules"] });
  return {
    create: useMutation({
      mutationFn: (input: { service: LocationService; locationId: string | null; billableServiceId: string; payBefore: boolean; oncePerVisit: boolean }) =>
        api.post<ChargeRule>("/billing/charge-rules", input),
      onSuccess,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: Partial<Pick<ChargeRule, "payBefore" | "oncePerVisit" | "isActive">> }) =>
        api.patch<ChargeRule & { releasedPatients: number }>(`/billing/charge-rules/${id}`, input),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete<{ releasedPatients: number }>(`/billing/charge-rules/${id}`),
      onSuccess: () => Promise.all([onSuccess(), queryClient.invalidateQueries({ queryKey: ["queue"] }), queryClient.invalidateQueries({ queryKey: ["billing"] })]),
    }),
  };
};

export const useUnpaid = (q: string) =>
  useQuery({
    queryKey: ["billing", "unpaid", q],
    queryFn: () => api.get<UnpaidVisit[]>("/billing/unpaid", { q: q || undefined }),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
  });

export const useRecentPayments = () =>
  useQuery({ queryKey: ["billing", "payments"], queryFn: () => api.get<RecentPayment[]>("/billing/payments", { mine: true }) });

const useInvalidateMoney = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["billing"] }),
      queryClient.invalidateQueries({ queryKey: ["queue"] }),
      queryClient.invalidateQueries({ queryKey: ["visits"] }),
    ]);
};

export const useTakePayment = () => {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (input: { visitId: string; chargeIds: string[]; method: PaymentMethod; reference?: string; tenderedMinor?: number }) =>
      api.post<Receipt>("/billing/payments", input),
    onSuccess: invalidate,
  });
};

export const useWaiveCharge = () => {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ chargeId, reason }: { chargeId: string; reason: string }) => api.post<Charge>(`/billing/charges/${chargeId}/waive`, { reason }),
    onSuccess: invalidate,
  });
};

export const fetchReceipt = (id: string) => api.get<Receipt>(`/billing/payments/${id}`);
