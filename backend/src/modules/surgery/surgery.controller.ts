import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { surgeryService } from "./surgery.service.js";
import { CreateTheatreInput, ScheduleSurgeryInput, UpdateSurgeryStatusInput } from "./surgery.validation.js";

export const surgeryController = {
  getTheatres: async (req: Request, res: Response) => {
    ok(res, await surgeryService.getTheatres(req.location!));
  },
  createTheatre: async (req: Request, res: Response) => {
    created(res, await surgeryService.createTheatre(req.location!, req.body as CreateTheatreInput));
  },
  getSurgeries: async (req: Request, res: Response) => {
    ok(res, await surgeryService.getSurgeries(req.location!));
  },
  scheduleSurgery: async (req: Request, res: Response) => {
    created(res, await surgeryService.scheduleSurgery(req.location!, req.body as ScheduleSurgeryInput));
  },
  updateStatus: async (req: Request<{ id: string }>, res: Response) => {
    ok(res, await surgeryService.updateStatus(req.user!, req.location!, req.params.id, req.body as UpdateSurgeryStatusInput));
  },
};
