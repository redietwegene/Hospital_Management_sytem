import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { LocationService, PatientSummary, VisitStatus, VisitType } from "../../types/api";

export type BillableCategory = "registration" | "consultation" | "laboratory" | "imaging" | "procedure" | "medicine" | "bed" | "other";
export type PaymentMethod = "cash" | "mobile_money" | "card" | "bank_transfer" | "other";
export type PaymentMode = "cash" | "insurance" | "credit" | "free";
export type ChargeStatus = "unpaid" | "paid" | "waived" | "cancelled" | "refunded";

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
  visitId: string;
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

// ─── Visit bill, refunds and invoices ───

export interface BillCharge extends Charge {
  paymentId: string | null;
  refundId: string | null;
  invoiceId: string | null;
  payment: { receiptNumber: string } | null;
}

export interface VisitBill {
  visit: { id: string; type: VisitType; status: VisitStatus; paymentMode: PaymentMode; startedAt: string; patient: PatientSummary };
  charges: BillCharge[];
  currency: string;
  totals: { unpaidMinor: number; paidMinor: number; waivedMinor: number; refundedMinor: number };
  invoices: { id: string; invoiceNumber: string; status: "issued" | "void"; totalMinor: number; issuedAt: string; payer: PaymentMode }[];
  refunds: { id: string; refundNumber: string; amountMinor: number; refundedAt: string; reason: string }[];
}

export interface Refund {
  id: string;
  refundNumber: string;
  receiptNumber: string;
  amountMinor: number;
  currency: string;
  method: PaymentMethod;
  reason: string;
  refundedAt: string;
  refundedByName: string | null;
  charges: { id: string; description: string; quantity: number; amountMinor: number }[];
  facility: { name: string; phone: string | null; addressLine1: string | null; city: string | null; email: string | null };
  patient: PatientSummary;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  payer: PaymentMode;
  status: "issued" | "void";
  totalMinor: number;
  paidMinor: number;
  currency: string;
  issuedAt: string;
  issuedByName: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  items: { id: string; description: string; quantity: number; unitPriceMinor: number; amountMinor: number; status: ChargeStatus; createdAt: string; receiptNumber: string | null }[];
  now: { paidMinor: number; balanceMinor: number };
  visit: { startedAt: string; endedAt: string | null; type: VisitType };
  facility: Refund["facility"];
  patient: PatientSummary;
}

export interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  payer: PaymentMode;
  status: "issued" | "void";
  totalMinor: number;
  balanceMinor: number;
  currency: string;
  issuedAt: string;
  visitId: string;
  patient: PatientSummary;
}

export const useVisitBill = (visitId: string | null) =>
  useQuery({ queryKey: ["billing", "bill", visitId], queryFn: () => api.get<VisitBill>(`/visits/${visitId}/bill`), enabled: !!visitId });

export const useRefund = () => {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ paymentId, ...input }: { paymentId: string; chargeIds: string[]; method: PaymentMethod; reason: string }) =>
      api.post<Refund>(`/billing/payments/${paymentId}/refund`, input),
    onSuccess: invalidate,
  });
};

export const useIssueInvoice = () => {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (visitId: string) => api.post<Invoice>(`/visits/${visitId}/invoices`), onSuccess: invalidate });
};

export const useVoidInvoice = () => {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post<Invoice>(`/billing/invoices/${id}/void`, { reason }),
    onSuccess: invalidate,
  });
};

export const useInvoices = (filter: { payer?: PaymentMode; outstanding?: boolean }) =>
  useQuery({
    queryKey: ["billing", "invoices", filter],
    queryFn: () => api.get<InvoiceRow[]>("/billing/invoices", { payer: filter.payer, outstanding: filter.outstanding ? "true" : undefined }),
  });

export const fetchInvoice = (id: string) => api.get<Invoice>(`/billing/invoices/${id}`);
export const fetchRefund = (id: string) => api.get<Refund>(`/billing/refunds/${id}`);
