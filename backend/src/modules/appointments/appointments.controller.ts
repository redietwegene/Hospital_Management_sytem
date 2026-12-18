import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { appointmentsService } from "./appointments.service.js";
import { AppointmentCheckInInput, CreateAppointmentInput, ListAppointmentsQuery, UpdateAppointmentStatusInput } from "./appointments.validation.js";

export const appointmentsController = {
  getAppointments: async (req: Request, res: Response) => {
    ok(res, await appointmentsService.getAppointments(req.location!, req.query as unknown as ListAppointmentsQuery));
  },
  getPatientAppointments: async (req: Request<{ patientId: string }>, res: Response) => {
    ok(res, await appointmentsService.getPatientAppointments(req.params.patientId));
  },
  create: async (req: Request, res: Response) => {
    created(res, await appointmentsService.create(req.user!, req.location!, req.body as CreateAppointmentInput));
  },
  checkIn: async (req: Request<{ id: string }>, res: Response) => {
    created(res, await appointmentsService.checkIn(req.user!, req.location!, req.params.id, req.body as AppointmentCheckInInput));
  },
  updateStatus: async (req: Request<{ id: string }>, res: Response) => {
    ok(res, await appointmentsService.updateStatus(req.location!, req.params.id, req.body as UpdateAppointmentStatusInput));
  },
};
