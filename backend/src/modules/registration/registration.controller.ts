import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { registrationService } from "./registration.service.js";
import {
  CancelEntryInput,
  CheckInInput,
  CompleteEntryInput,
  EmergencyAdmitInput,
  DestinationsQuery,
  EndVisitInput,
  QueueQuery,
} from "./registration.validation.js";

type IdParams = { id: string };

// Routes using these handlers run `authenticate` and `requireLocation`, so user and location are set.
export const registrationController = {
  checkIn: async (req: Request, res: Response) => {
    created(res, await registrationService.checkIn(req.user!, req.location!, req.body as CheckInInput));
  },

  emergencyAdmit: async (req: Request, res: Response) => {
    created(res, await registrationService.emergencyAdmit(req.user!, req.location!, req.body as EmergencyAdmitInput));
  },

  queue: async (req: Request, res: Response) => {
    const { service } = req.query as unknown as QueueQuery;
    ok(res, await registrationService.listQueue(req.user!, req.location!, service));
  },

  call: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.call(req.user!, req.location!, req.params.id));
  },

  start: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.start(req.user!, req.location!, req.params.id));
  },

  requeue: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.requeue(req.user!, req.location!, req.params.id));
  },

  complete: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.complete(req.user!, req.location!, req.params.id, req.body as CompleteEntryInput));
  },

  cancel: async (req: Request<IdParams>, res: Response) => {
    const { reason } = req.body as CancelEntryInput;
    ok(res, await registrationService.cancel(req.user!, req.location!, req.params.id, reason));
  },

  getVisit: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.getVisit(req.params.id));
  },

  endVisit: async (req: Request<IdParams>, res: Response) => {
    ok(res, await registrationService.endVisit(req.params.id, req.body as EndVisitInput));
  },

  destinations: async (req: Request, res: Response) => {
    const { patientId, specialtyId } = req.query as unknown as DestinationsQuery;
    ok(res, await registrationService.destinations(req.location!, patientId, specialtyId));
  },
};
