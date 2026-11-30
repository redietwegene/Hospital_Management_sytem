import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { Ward } from "../inpatient/inpatient.api";

export interface ShiftRoster {
  id: string;
  userId: string;
  facilityId: string;
  wardId: string | null;
  shiftType: "day" | "night" | "on_call";
  startTime: string;
  endTime: string;
  user: any;
  ward: Ward | null;
}

export interface PayrollRecord {
  id: string;
  userId: string;
  periodStart: string;
  periodEnd: string;
  baseSalaryMinor: number;
  shiftBonusMinor: number;
  totalAmountMinor: number;
  status: "draft" | "paid";
  user: any;
}

export const useShifts = (enabled = true) =>
  useQuery({
    queryKey: ["hr", "shifts"],
    queryFn: () => api.get<ShiftRoster[]>("/hr/shifts"),
    enabled,
  });

export const useAssignShift = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<ShiftRoster>("/hr/shifts", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hr", "shifts"] }),
  });
};

// Only fetched for users holding hr.payroll.read: salaries are never sent to anyone else.
export const usePayrollRecords = (enabled = true) =>
  useQuery({
    queryKey: ["hr", "payroll"],
    queryFn: () => api.get<PayrollRecord[]>("/hr/payroll"),
    enabled,
  });

export const useGeneratePayroll = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<PayrollRecord>("/hr/payroll", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["hr", "payroll"] }),
  });
};
