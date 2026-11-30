import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { triageService } from "./triage.service.js";
import { RecordTriageInput } from "./triage.validation.js";

type IdParams = { id: string };

export const triageController = {
  record: async (req: Request<IdParams>, res: Response) => {
    created(res, await triageService.record(req.user!, req.location!, req.params.id, req.body as RecordTriageInput));
  },

  list: async (req: Request<IdParams>, res: Response) => {
    ok(res, await triageService.listForVisit(req.params.id));
  },
};
