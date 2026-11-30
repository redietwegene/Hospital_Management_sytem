import { z } from "zod";
import { OrderCategory } from "../../generated/prisma/enums.js";

export const worklistQuerySchema = z.object({
  category: z.enum(OrderCategory),
  // "active": still to do. "done": verified or cancelled in the last day.
  view: z.enum(["active", "done"]).default("active"),
});

export const resultsSchema = z.object({
  // Lab: value per result field code.
  results: z.record(z.string().trim().min(1).max(30), z.string().trim().max(200)).optional(),
  comment: z.string().trim().max(2000).nullable().optional(),
  // Imaging report.
  findings: z.string().trim().max(20000).nullable().optional(),
  impression: z.string().trim().max(5000).nullable().optional(),
  // Enter and release in one step (needs the verify privilege), e.g. small labs with one technologist.
  verify: z.boolean().default(false),
});

export const cancelItemSchema = z.object({
  reason: z.string().trim().min(1).max(200),
});

export type WorklistQuery = z.infer<typeof worklistQuerySchema>;
export type ResultsInput = z.infer<typeof resultsSchema>;
export type CancelItemInput = z.infer<typeof cancelItemSchema>;
