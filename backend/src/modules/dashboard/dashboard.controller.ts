import { Request, Response } from "express";
import { ok } from "../../utils/response.js";
import { dashboardService } from "./dashboard.service.js";

export const dashboardController = {
  getStats: async (req: Request, res: Response) => {
    ok(res, await dashboardService.getStats(req.user!, req.location!));
  },
};
