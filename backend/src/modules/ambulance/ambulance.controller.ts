import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { ambulanceService } from "./ambulance.service.js";
import { CreateAmbulanceInput, DispatchAmbulanceInput, UpdateDispatchStatusInput } from "./ambulance.validation.js";

export const ambulanceController = {
  getAmbulances: async (req: Request, res: Response) => {
    ok(res, await ambulanceService.getAmbulances(req.location!));
  },
  createAmbulance: async (req: Request, res: Response) => {
    created(res, await ambulanceService.createAmbulance(req.location!, req.body as CreateAmbulanceInput));
  },
  getDispatches: async (req: Request, res: Response) => {
    ok(res, await ambulanceService.getDispatches(req.location!));
  },
  dispatchAmbulance: async (req: Request, res: Response) => {
    created(res, await ambulanceService.dispatchAmbulance(req.location!, req.body as DispatchAmbulanceInput));
  },
  updateDispatchStatus: async (req: Request<{ id: string }>, res: Response) => {
    ok(res, await ambulanceService.updateDispatchStatus(req.location!, req.params.id, req.body as UpdateDispatchStatusInput));
  },
};
