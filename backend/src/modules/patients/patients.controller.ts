import { Request, Response } from "express";
import { created, ok, paginated } from "../../utils/response.js";
import { patientsService } from "./patients.service.js";
import { CreatePatientInput, DuplicatesQuery, SearchPatientsQuery, UpdatePatientInput } from "./patients.validation.js";

type IdParams = { id: string };

export const patientsController = {
  search: async (req: Request, res: Response) => {
    const { items, meta } = await patientsService.search(req.query as unknown as SearchPatientsQuery);
    paginated(res, items, meta);
  },

  duplicates: async (req: Request, res: Response) => {
    ok(res, await patientsService.findDuplicates(req.query as unknown as DuplicatesQuery));
  },

  get: async (req: Request<IdParams>, res: Response) => {
    ok(res, await patientsService.view(req.params.id));
  },

  visits: async (req: Request<IdParams>, res: Response) => {
    ok(res, await patientsService.listVisits(req.params.id));
  },

  identifierTypes: async (_req: Request, res: Response) => {
    ok(res, await patientsService.listIdentifierTypes());
  },

  create: async (req: Request, res: Response) => {
    created(res, await patientsService.create(req.user!, req.location, req.body as CreatePatientInput));
  },

  update: async (req: Request<IdParams>, res: Response) => {
    ok(res, await patientsService.update(req.user!, req.params.id, req.body as UpdatePatientInput));
  },
};
