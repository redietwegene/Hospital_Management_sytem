import { Request, Response } from "express";
import { ok } from "../../utils/response.js";
import { diagnosticsService } from "./diagnostics.service.js";
import { CancelItemInput, ResultsInput, WorklistQuery } from "./diagnostics.validation.js";

type IdParams = { id: string };

export const diagnosticsController = {
  worklist: async (req: Request, res: Response) => {
    const { category, view } = req.query as unknown as WorklistQuery;
    ok(res, await diagnosticsService.worklist(req.user!, req.location!, category, view));
  },
  collect: async (req: Request<IdParams>, res: Response) => {
    ok(res, await diagnosticsService.collect(req.user!, req.location!, req.params.id));
  },
  saveResults: async (req: Request<IdParams>, res: Response) => {
    ok(res, await diagnosticsService.saveResults(req.user!, req.location!, req.params.id, req.body as ResultsInput));
  },
  verify: async (req: Request<IdParams>, res: Response) => {
    ok(res, await diagnosticsService.verify(req.user!, req.location!, req.params.id));
  },
  cancel: async (req: Request<IdParams>, res: Response) => {
    ok(res, await diagnosticsService.cancel(req.user!, req.params.id, req.body as CancelItemInput));
  },
};
