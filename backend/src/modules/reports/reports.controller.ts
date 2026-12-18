import { Request, Response } from "express";
import { ok } from "../../utils/response.js";
import { reportsService } from "./reports.service.js";
import { ReportRange } from "./reports.validation.js";

const range = (req: Request) => req.query as unknown as ReportRange;

export const reportsController = {
  attendance: async (req: Request, res: Response) => ok(res, await reportsService.attendance(req.location!, range(req))),
  diagnoses: async (req: Request, res: Response) => ok(res, await reportsService.diagnoses(req.location!, range(req))),
  cashier: async (req: Request, res: Response) => ok(res, await reportsService.cashier(req.location!, range(req))),
};
