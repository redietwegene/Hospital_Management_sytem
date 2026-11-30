import { Request, Response } from "express";
import { paginated } from "../../utils/response.js";
import { auditService } from "./audit.service.js";
import { ListAuditLogsQuery } from "./audit.validation.js";

export const auditController = {
  list: async (req: Request, res: Response) => {
    const { items, meta } = await auditService.list(req.query as unknown as ListAuditLogsQuery);
    paginated(res, items, meta);
  },
};
