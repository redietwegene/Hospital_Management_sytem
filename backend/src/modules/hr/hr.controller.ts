import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { hrService } from "./hr.service.js";
import { AssignShiftInput, GeneratePayrollInput } from "./hr.validation.js";

export const hrController = {
  getShifts: async (req: Request, res: Response) => {
    ok(res, await hrService.getShifts(req.location!));
  },
  assignShift: async (req: Request, res: Response) => {
    created(res, await hrService.assignShift(req.location!, req.body as AssignShiftInput));
  },
  getPayrollRecords: async (_req: Request, res: Response) => {
    ok(res, await hrService.getPayrollRecords());
  },
  generatePayroll: async (req: Request, res: Response) => {
    created(res, await hrService.generatePayroll(req.body as GeneratePayrollInput));
  },
};
