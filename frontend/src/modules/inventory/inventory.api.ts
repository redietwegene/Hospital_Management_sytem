import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";

export type StockLevel = "out" | "low" | "ok";
export interface StockBatch {
  id: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  expired: boolean;
  unitCostMinor: number | null;
}
export interface StockRow {
  id: string;
  code: string;
  name: string;
  form: string;
  strength: string;
  isActive: boolean;
  reorderLevel: number | null;
  usable: number;
  expired: number;
  onOrder: number;
  level: StockLevel;
  batches: StockBatch[];
}

export type AdjustReason = "count_correction" | "expired" | "damaged" | "lost" | "other";
export const ADJUST_REASONS: Record<AdjustReason, string> = {
  count_correction: "Count correction",
  expired: "Expired — removed",
  damaged: "Damaged",
  lost: "Lost / missing",
  other: "Other",
};

export interface Movement {
  id: string;
  type: "received" | "dispensed" | "adjusted";
  quantity: number;
  balanceAfter: number;
  reason: AdjustReason | null;
  note: string | null;
  createdAt: string;
  byName: string | null;
  medication: { id: string; name: string; strength: string; form: string };
  inventory: { batchNumber: string; expiryDate: string };
  purchaseOrder: { id: string; poNumber: string } | null;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
}

export type PoStatus = "draft" | "ordered" | "partially_received" | "received" | "closed" | "cancelled";
export const PO_STATUS: Record<PoStatus, { label: string; color: "default" | "info" | "warning" | "success" | "error" }> = {
  draft: { label: "Draft", color: "default" },
  ordered: { label: "Ordered", color: "info" },
  partially_received: { label: "Partly received", color: "warning" },
  received: { label: "Received", color: "success" },
  closed: { label: "Closed short", color: "default" },
  cancelled: { label: "Cancelled", color: "error" },
};

export interface PoLine {
  id: string;
  medicationId: string;
  quantityOrdered: number;
  quantityReceived: number;
  remaining: number;
  unitCostMinor: number | null;
  medication: { id: string; code: string; name: string; form: string; strength: string };
}
export interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: PoStatus;
  expectedDate: string | null;
  notes: string | null;
  createdAt: string;
  orderedAt: string | null;
  closeReason: string | null;
  supplier: { id: string; name: string; phone: string | null };
  lines: PoLine[];
  totalCostMinor: number | null;
}

export interface PoInput {
  supplierId: string;
  expectedDate?: string | null;
  notes?: string | null;
  lines: { medicationId: string; quantityOrdered: number; unitCostMinor?: number | null }[];
}

const useInvalidate = () => {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["pharmacy"] })]);
};

export const useStock = () => useQuery({ queryKey: ["inventory", "stock"], queryFn: () => api.get<StockRow[]>("/inventory/stock") });
export const useMovements = (medicationId?: string) =>
  useQuery({ queryKey: ["inventory", "movements", medicationId], queryFn: () => api.get<Movement[]>("/inventory/movements", { medicationId }) });
export const useSuppliers = (includeInactive = false) =>
  useQuery({ queryKey: ["inventory", "suppliers", includeInactive], queryFn: () => api.get<Supplier[]>("/inventory/suppliers", { includeInactive: includeInactive ? "true" : undefined }) });
export const usePurchaseOrders = (status?: PoStatus) =>
  useQuery({ queryKey: ["inventory", "pos", status], queryFn: () => api.get<PurchaseOrder[]>("/inventory/purchase-orders", { status }) });

export const useAdjustStock = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: ({ batchId, ...input }: { batchId: string; newQuantity: number; reason: AdjustReason; note?: string | null }) =>
      api.post<Movement>(`/inventory/stock/${batchId}/adjust`, input),
    onSuccess,
  });
};

export const useSaveSupplier = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<Omit<Supplier, "id">> }) =>
      id ? api.patch<Supplier>(`/inventory/suppliers/${id}`, input) : api.post<Supplier>("/inventory/suppliers", input),
    onSuccess,
  });
};

export const useSavePurchaseOrder = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PoInput }) =>
      id ? api.patch<PurchaseOrder>(`/inventory/purchase-orders/${id}`, input) : api.post<PurchaseOrder>("/inventory/purchase-orders", input),
    onSuccess,
  });
};

export const usePoAction = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: "order" | "cancel" | "close"; reason?: string }) =>
      api.post<PurchaseOrder>(`/inventory/purchase-orders/${id}/${action}`, reason ? { reason } : {}),
    onSuccess,
  });
};

export const useReceivePo = () => {
  const onSuccess = useInvalidate();
  return useMutation({
    mutationFn: ({ id, lines }: { id: string; lines: { lineId: string; quantity: number; batchNumber: string; expiryDate: string; unitCostMinor?: number | null }[] }) =>
      api.post<PurchaseOrder>(`/inventory/purchase-orders/${id}/receive`, { lines }),
    onSuccess,
  });
};
