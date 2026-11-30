import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { appointmentsController } from "./appointments.controller.js";
import {
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  patientIdParamSchema,
  updateAppointmentStatusSchema,
} from "./appointments.validation.js";

const router = Router();

router.use("/appointments", authenticate);

router.get(
  "/appointments",
  requireLocation,
  requirePermission("appointments.read"),
  validate({ query: listAppointmentsQuerySchema }),
  appointmentsController.getAppointments,
);
router.post(
  "/appointments",
  requireLocation,
  requirePermission("appointments.manage"),
  validate({ body: createAppointmentSchema }),
  appointmentsController.create,
);
router.get(
  "/appointments/patients/:patientId",
  requirePermission("appointments.read"),
  validate({ params: patientIdParamSchema }),
  appointmentsController.getPatientAppointments,
);
router.patch(
  "/appointments/:id/status",
  requireLocation,
  requirePermission("appointments.manage"),
  validate({ params: idParamSchema, body: updateAppointmentStatusSchema }),
  appointmentsController.updateStatus,
);

export default router;
