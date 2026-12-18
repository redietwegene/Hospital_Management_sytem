import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/http/client";
import type { PaymentMethod } from "../billing/billing.api";

export interface ReportRange {
  from: string; // YYYY-MM-DD, in the facility's time zone
  to: string;
}

export interface AttendanceDay {
  day: string;
  total: number;
  outpatient: number;
  emergency: number;
  inpatient: number;
  newPatients: number;
  returningPatients: number;
  triage: { emergency: number; urgent: number; standard: number; nonUrgent: number; notTriaged: number };
}
export interface AttendanceReport extends ReportRange {
  timeZone: string;
  days: AttendanceDay[];
  totals: Omit<AttendanceDay, "day">;
}

export interface DiagnosisRow {
  code: string | null;
  title: string;
  total: number;
  confirmed: number;
  female: number;
  male: number;
  otherSex: number;
  under5: number;
  age5to14: number;
  age15plus: number;
  ageUnknown: number;
}
export interface DiagnosesReport extends ReportRange {
  timeZone: string;
  rows: DiagnosisRow[];
  totalCases: number;
}

export interface CashierReport extends ReportRange {
  timeZone: string;
  currency: string;
  days: { day: string; currency: string; receipts: number; totalMinor: number; byMethod: Partial<Record<PaymentMethod, number>>; refundsMinor: number; netMinor: number }[];
  totals: { currency: string; receipts: number; totalMinor: number; refundsMinor: number; netMinor: number }[];
  cashiers: { userId: string | null; name: string; currency: string; receipts: number; totalMinor: number }[];
}

const useReport = <T,>(name: string, range: ReportRange, enabled: boolean) =>
  useQuery({
    queryKey: ["reports", name, range],
    queryFn: () => api.get<T>(`/reports/${name}?from=${range.from}&to=${range.to}`),
    enabled: enabled && !!range.from && !!range.to && range.to >= range.from,
  });

export const useAttendanceReport = (range: ReportRange, enabled: boolean) => useReport<AttendanceReport>("attendance", range, enabled);
export const useDiagnosesReport = (range: ReportRange, enabled: boolean) => useReport<DiagnosesReport>("diagnoses", range, enabled);
export const useCashierReport = (range: ReportRange, enabled: boolean) => useReport<CashierReport>("cashier", range, enabled);

// Today as YYYY-MM-DD in the facility's time zone (not the browser's).
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Quick ranges, by the facility's calendar.
export const presetRange = (preset: "today" | "7days" | "month" | "lastMonth", timeZone: string): ReportRange => {
  const today = todayIn(timeZone);
  const firstOfMonth = `${today.slice(0, 8)}01`;
  if (preset === "today") return { from: today, to: today };
  if (preset === "7days") return { from: shift(today, -6), to: today };
  if (preset === "month") return { from: firstOfMonth, to: today };
  const lastOfPrev = shift(firstOfMonth, -1);
  return { from: `${lastOfPrev.slice(0, 8)}01`, to: lastOfPrev };
};

// Builds a CSV file (opens in Excel) and hands it to the browser to save.
export const downloadCsv = (fileName: string, header: string[], rows: (string | number | null)[][]) => {
  const cell = (v: string | number | null) => {
    let s = v == null ? "" : String(v);
    // Free text (e.g. a typed diagnosis) starting with = + - @ would run as a formula in Excel.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  // The byte-order mark makes Excel read non-English names correctly.
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};
