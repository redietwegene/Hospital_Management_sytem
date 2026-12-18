import { SessionLocation } from "../auth/auth.types.js";
import { reportsRepository } from "./reports.repository.js";
import { ReportRange } from "./reports.validation.js";

// Postgres returns counts as bigint; report numbers are small enough for plain numbers.
const num = (v: bigint | number | null) => Number(v ?? 0);

const sumBy = <T>(rows: T[], keys: (keyof T)[]) =>
  Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + (r[k] as number), 0)])) as Record<keyof T, number>;

export const reportsService = {
  attendance: async (location: SessionLocation, range: ReportRange) => {
    const { id, timeZone } = location.facility;
    const days = (await reportsRepository.attendance(id, timeZone, range.from, range.to)).map((r) => ({
      day: r.day,
      total: num(r.total),
      outpatient: num(r.outpatient),
      emergency: num(r.emergency),
      inpatient: num(r.inpatient),
      newPatients: num(r.new_patients),
      returningPatients: num(r.total) - num(r.new_patients),
      triage: {
        emergency: num(r.triage_emergency),
        urgent: num(r.triage_urgent),
        standard: num(r.triage_standard),
        nonUrgent: num(r.triage_non_urgent),
        notTriaged: num(r.not_triaged),
      },
    }));
    // Visit type and triage category both have an "emergency" count, so they are summed separately.
    const visits = days.map(({ triage: _, ...d }) => d);
    return {
      ...range,
      timeZone,
      days,
      totals: {
        ...sumBy(visits, ["total", "outpatient", "emergency", "inpatient", "newPatients", "returningPatients"]),
        triage: sumBy(days.map((d) => d.triage), ["emergency", "urgent", "standard", "nonUrgent", "notTriaged"]),
      },
    };
  },

  diagnoses: async (location: SessionLocation, range: ReportRange) => {
    const { id, timeZone } = location.facility;
    const rows = (await reportsRepository.diagnoses(id, timeZone, range.from, range.to)).map((r) => ({
      code: r.code,
      title: r.title,
      total: num(r.total),
      confirmed: num(r.confirmed),
      female: num(r.female),
      male: num(r.male),
      otherSex: num(r.other_sex),
      under5: num(r.under5),
      age5to14: num(r.age5to14),
      age15plus: num(r.age15plus),
      ageUnknown: num(r.age_unknown),
    }));
    return { ...range, timeZone, rows, totalCases: rows.reduce((s, r) => s + r.total, 0) };
  },

  cashier: async (location: SessionLocation, range: ReportRange) => {
    const { id, timeZone, currency } = location.facility;
    const [byDayMethod, byStaff, refunds] = await Promise.all([
      reportsRepository.cashierByDay(id, timeZone, range.from, range.to),
      reportsRepository.cashierByStaff(id, timeZone, range.from, range.to),
      reportsRepository.refundsByDay(id, timeZone, range.from, range.to),
    ]);
    // One row per day (and currency, if payments were ever taken in another one), methods as columns.
    type DayRow = { day: string; currency: string; receipts: number; totalMinor: number; byMethod: Record<string, number>; refundsMinor: number; netMinor: number };
    const days = new Map<string, DayRow>();
    const blank = (day: string, currency: string): DayRow => ({ day, currency, receipts: 0, totalMinor: 0, byMethod: {}, refundsMinor: 0, netMinor: 0 });
    for (const r of byDayMethod) {
      const key = `${r.day}|${r.currency}`;
      const row = days.get(key) ?? blank(r.day, r.currency);
      row.receipts += num(r.receipts);
      row.totalMinor += num(r.amount_minor);
      row.byMethod[r.method] = num(r.amount_minor);
      days.set(key, row);
    }
    // Refunds count on the day the money went back, which may have no payments.
    for (const r of refunds) {
      const key = `${r.day}|${r.currency}`;
      const row = days.get(key) ?? blank(r.day, r.currency);
      row.refundsMinor += num(r.amount_minor);
      days.set(key, row);
    }
    const dayRows = [...days.values()].map((d) => ({ ...d, netMinor: d.totalMinor - d.refundsMinor })).sort((a, b) => a.day.localeCompare(b.day) || a.currency.localeCompare(b.currency));
    const totals = new Map<string, { currency: string; receipts: number; totalMinor: number; refundsMinor: number; netMinor: number }>();
    for (const d of dayRows) {
      const t = totals.get(d.currency) ?? { currency: d.currency, receipts: 0, totalMinor: 0, refundsMinor: 0, netMinor: 0 };
      t.receipts += d.receipts;
      t.totalMinor += d.totalMinor;
      t.refundsMinor += d.refundsMinor;
      t.netMinor += d.netMinor;
      totals.set(d.currency, t);
    }
    return {
      ...range,
      timeZone,
      currency,
      days: dayRows,
      totals: [...totals.values()],
      cashiers: byStaff.map((s) => ({
        userId: s.user_id,
        name: s.given_name ? `${s.given_name} ${s.family_name ?? ""}`.trim() : "Unknown",
        currency: s.currency,
        receipts: num(s.receipts),
        totalMinor: num(s.amount_minor),
      })),
    };
  },
};
