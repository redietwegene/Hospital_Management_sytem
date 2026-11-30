import { z } from "zod";

export const assignShiftSchema = z
  .object({
    userId: z.uuid(),
    wardId: z.uuid().optional(),
    shiftType: z.enum(["day", "night", "on_call"]),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
  })
  .refine((s) => s.endTime > s.startTime, { path: ["endTime"], message: "The shift must end after it starts" });
export type AssignShiftInput = z.infer<typeof assignShiftSchema>;

export const generatePayrollSchema = z
  .object({
    userId: z.uuid(),
    periodStart: z.coerce.date(),
    periodEnd: z.coerce.date(),
    baseSalaryMinor: z.number().int().nonnegative(),
    shiftBonusMinor: z.number().int().nonnegative().default(0),
  })
  .refine((p) => p.periodEnd >= p.periodStart, { path: ["periodEnd"], message: "The period must end after it starts" });
export type GeneratePayrollInput = z.infer<typeof generatePayrollSchema>;
