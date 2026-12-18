import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { inpatientService } from "./inpatient.service.js";
import {
  AddBedsInput,
  AdmitPatientInput,
  CreateWardInput,
  DischargePatientInput,
  TransferPatientInput,
  UpdateBedInput,
  UpdateBedStatusInput,
  UpdateWardInput,
} from "./inpatient.validation.js";

type IdParams = { id: string };

export const inpatientController = {
  getWardsForSetup: async (req: Request, res: Response) => {
    ok(res, await inpatientService.getWardsForSetup(req.location!));
  },
  createWard: async (req: Request, res: Response) => {
    created(res, await inpatientService.createWard(req.location!, req.body as CreateWardInput));
  },
  updateWard: async (req: Request<IdParams>, res: Response) => {
    ok(res, await inpatientService.updateWard(req.location!, req.params.id, req.body as UpdateWardInput));
  },
  addBeds: async (req: Request<IdParams>, res: Response) => {
    created(res, await inpatientService.addBeds(req.location!, req.params.id, req.body as AddBedsInput));
  },
  updateBed: async (req: Request<IdParams>, res: Response) => {
    ok(res, await inpatientService.updateBed(req.location!, req.params.id, req.body as UpdateBedInput));
  },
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
