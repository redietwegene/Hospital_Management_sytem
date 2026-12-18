import { z } from "zod";

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const DAY = 24 * 60 * 60 * 1000;

// Calendar days in the facility's time zone, both included.
export const reportRangeSchema = z
  .object({ from: isoDay, to: isoDay })
  .refine((r) => r.to >= r.from, { path: ["to"], message: "The end date must not be before the start date" })
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 366 * DAY, { path: ["to"], message: "Choose at most one year" });
export type ReportRange = z.infer<typeof reportRangeSchema>;
