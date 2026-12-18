import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { PatientSummary } from "../../types/api";

export interface Medication {
  id: string;
  code: string;
  name: string;
  genericName: string | null;
  form: string;
  strength: string;
  reorderLevel: number | null;
  isActive: boolean;
}

export type MedicationOrderStatus = "active" | "completed" | "discontinued" | "cancelled";
export type AdministrationStatus = "scheduled" | "given" | "missed" | "refused";

export interface MedicationAdministration {
  id: string;
  orderId: string;
  scheduledTime: string;
  administeredAt: string | null;
  administeredBy: string | null;
  status: AdministrationStatus;
  notes: string | null;
}

export interface MedicationOrder {
  id: string;
  visitId: string;
  patientId: string;
  medicationId: string;
  dosage: string;
  route: string;
  frequency: string;
  durationDays: number | null;
  instructions: string | null;
  status: MedicationOrderStatus;
  prescribedAt: string;
  prescribedBy: string | null;
  medication: Medication;
  administrations: MedicationAdministration[];
}

export interface InventoryItem {
  id: string;
  medicationId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCostMinor: number | null;
  medication: Medication;
}

export interface DispenseRecord {
  id: string;
  orderId: string | null;
  patientId: string;
  medicationId: string;
  quantity: number;
  dispensedAt: string;
  dispensedById: string;
  medication: Medication;
  patient: any;
  dispensedBy: any;
}

// Active medicines (for prescribing); the formulary screen also asks for inactive ones.
export const useMedications = (includeInactive = false) =>
  useQuery({
    queryKey: ["pharmacy", "medications", { includeInactive }],
    queryFn: () => api.get<Medication[]>(`/pharmacy/medications${includeInactive ? "?includeInactive=true" : ""}`),
  });

export interface MedicationInput {
  code?: string;
  name?: string;
  genericName?: string | null;
  form?: string;
  strength?: string;
  reorderLevel?: number | null;
  isActive?: boolean;
}

// Without an id: adds a medicine (code required). With one: changes it (the code can't change).
export const useSaveMedication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: MedicationInput }) =>
      id ? api.patch<Medication>(`/pharmacy/medications/${id}`, input) : api.post<Medication>("/pharmacy/medications", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pharmacy", "medications"] }),
  });
};

export const useVisitMedicationOrders = (visitId: string) =>
  useQuery({
    queryKey: ["pharmacy", "orders", { visitId }],
    queryFn: () => api.get<MedicationOrder[]>(`/pharmacy/visits/${visitId}/orders`),
    enabled: !!visitId,
  });

export const usePatientMedicationOrders = (patientId: string) =>
  useQuery({
    queryKey: ["pharmacy", "orders", { patientId }],
    queryFn: () => api.get<MedicationOrder[]>(`/pharmacy/patients/${patientId}/orders`),
    enabled: !!patientId,
  });

export const useCreateMedicationOrder = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      visitId: string;
      medicationId: string;
      dosage: string;
      route: string;
      frequency: string;
      durationDays?: number;
      instructions?: string;
    }) => api.post<MedicationOrder>("/pharmacy/orders", input),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "orders", { visitId: variables.visitId }] });
    },
  });
};

export const useAdministerMedication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      orderId: string;
      scheduledTime: string;
      status: AdministrationStatus;
      notes?: string;
    }) => api.post<MedicationAdministration>("/pharmacy/administrations", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "orders"] });
    },
  });
};

export const useInventory = () =>
  useQuery({
    queryKey: ["pharmacy", "inventory"],
    queryFn: () => api.get<InventoryItem[]>("/pharmacy/inventory"),
  });

export const useAddInventory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<InventoryItem>("/pharmacy/inventory", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "inventory"] });
    },
  });
};

export const useDispenses = (enabled = true) =>
  useQuery({
    queryKey: ["pharmacy", "dispenses"],
    queryFn: () => api.get<DispenseRecord[]>("/pharmacy/dispenses"),
    enabled,
  });

// A prescription waiting at the pharmacy (GET /pharmacy/orders/pending).
export interface PendingOrder extends Omit<MedicationOrder, "administrations"> {
  patient: PatientSummary;
  visit: { id: string; type: "outpatient" | "emergency" | "inpatient" };
  prescriber: { id: string; givenName: string; familyName: string; title: string | null } | null;
  // Units already handed out for this order (partial supplies).
  dispensedQuantity: number;
}

export const usePendingOrders = (enabled = true) =>
  useQuery({
    queryKey: ["pharmacy", "orders", "pending"],
    queryFn: () => api.get<PendingOrder[]>("/pharmacy/orders/pending"),
    refetchInterval: 20_000,
    enabled,
  });

export interface DispenseInput {
  patientId: string;
  medicationId: string;
  orderId?: string;
  quantity: number;
  // false: a partial supply, the prescription stays open.
  completeOrder?: boolean;
}

// Unexpired units on the shelf per medication, from the inventory list.
export const usableStock = (inventory: InventoryItem[] | undefined) => {
  const today = new Date().toISOString().slice(0, 10);
  const totals = new Map<string, number>();
  for (const item of inventory ?? []) {
    if (item.expiryDate.slice(0, 10) < today) continue;
    totals.set(item.medicationId, (totals.get(item.medicationId) ?? 0) + item.quantity);
  }
  return totals;
};

export const useDispenseMedication = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DispenseInput) => api.post<DispenseRecord>("/pharmacy/dispenses", input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "inventory"] });
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "dispenses"] });
      queryClient.invalidateQueries({ queryKey: ["pharmacy", "orders"] });
    },
  });
};
