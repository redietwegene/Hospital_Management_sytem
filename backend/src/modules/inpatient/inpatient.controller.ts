import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { inpatientService } from "./inpatient.service.js";
import { AdmitPatientInput, DischargePatientInput, TransferPatientInput, UpdateBedStatusInput } from "./inpatient.validation.js";

type IdParams = { id: string };

export const inpatientController = {
  getWards: async (req: Request, res: Response) => {
    ok(res, await inpatientService.getWards(req.location!));
  },
  admitPatient: async (req: Request, res: Response) => {
    created(res, await inpatientService.admitPatient(req.user!, req.location!, req.body as AdmitPatientInput));
  },
  transferPatient: async (req: Request<IdParams>, res: Response) => {
    ok(res, await inpatientService.transferPatient(req.location!, req.params.id, req.body as TransferPatientInput));
  },
  dischargePatient: async (req: Request<IdParams>, res: Response) => {
    ok(res, await inpatientService.dischargePatient(req.user!, req.location!, req.params.id, req.body as DischargePatientInput));
  },
  updateBedStatus: async (req: Request<IdParams>, res: Response) => {
    ok(res, await inpatientService.updateBedStatus(req.location!, req.params.id, req.body as UpdateBedStatusInput));
  },
};
