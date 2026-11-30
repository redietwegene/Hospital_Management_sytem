import { Request, Response } from "express";
import { created, noContent, ok } from "../../utils/response.js";
import { clinicalService } from "./clinical.service.js";
import {
  AddDiagnosisInput,
  CreateTestInput,
  ImportCodesInput,
  ListTestsQuery,
  NoteInput,
  OrderPaymentInput,
  PlaceOrderInput,
  UpdateDiagnosisInput,
  UpdateTestInput,
} from "./clinical.validation.js";

type IdParams = { id: string };

export const clinicalController = {
  chart: async (req: Request<IdParams>, res: Response) => {
    ok(res, await clinicalService.getChart(req.user!, req.params.id));
  },
  saveNote: async (req: Request<IdParams>, res: Response) => {
    ok(res, await clinicalService.saveMyNote(req.user!, req.location!, req.params.id, req.body as NoteInput));
  },

  searchCodes: async (req: Request, res: Response) => {
    ok(res, await clinicalService.searchCodes((req.query as { q: string }).q));
  },
  importCodes: async (req: Request, res: Response) => {
    ok(res, await clinicalService.importCodes(req.body as ImportCodesInput));
  },
  addDiagnosis: async (req: Request<IdParams>, res: Response) => {
    created(res, await clinicalService.addDiagnosis(req.user!, req.params.id, req.body as AddDiagnosisInput));
  },
  updateDiagnosis: async (req: Request<IdParams>, res: Response) => {
    ok(res, await clinicalService.updateDiagnosis(req.params.id, req.body as UpdateDiagnosisInput));
  },
  removeDiagnosis: async (req: Request<IdParams>, res: Response) => {
    await clinicalService.removeDiagnosis(req.user!, req.params.id);
    noContent(res);
  },

  listTests: async (req: Request, res: Response) => {
    const { category, includeInactive } = req.query as unknown as ListTestsQuery;
    ok(res, await clinicalService.listTests(req.user!, req.location, category, includeInactive));
  },
  createTest: async (req: Request, res: Response) => {
    created(res, await clinicalService.createTest(req.user!, req.location, req.body as CreateTestInput));
  },
  updateTest: async (req: Request<IdParams>, res: Response) => {
    ok(res, await clinicalService.updateTest(req.user!, req.params.id, req.body as UpdateTestInput));
  },
  getOrderPayment: async (req: Request, res: Response) => {
    ok(res, await clinicalService.getOrderPayment(req.location));
  },
  setOrderPayment: async (req: Request, res: Response) => {
    ok(res, await clinicalService.setOrderPayment(req.user!, req.location, req.body as OrderPaymentInput));
  },

  placeOrder: async (req: Request<IdParams>, res: Response) => {
    created(res, await clinicalService.placeOrder(req.user!, req.location!, req.params.id, req.body as PlaceOrderInput));
  },
};
