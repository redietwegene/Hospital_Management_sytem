import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { registrationController } from "./registration.controller.js";
import {
  cancelEntrySchema,
  checkInSchema,
  completeEntrySchema,
  destinationsQuerySchema,
  emergencyAdmitSchema,
  endVisitSchema,
  queueQuerySchema,
} from "./registration.validation.js";

const router = Router();

// Queue work happens at a place: every route needs the user's current location.
router.use(["/visits", "/queue", "/queue-entries"], authenticate);

const seesVisits = requireAnyPermission("encounters.read", "registration.check_in", "triage.read", "registration.queue.manage");
const params = validate({ params: idParamSchema });

// Registered before /visits/:id so "destinations" isn't read as an id.
router.get(
  "/visits/destinations",
  requireLocation,
  seesVisits,
  validate({ query: destinationsQuerySchema }),
  registrationController.destinations,
);
router.post(
  "/visits",
  requireLocation,
  requirePermission("registration.check_in"),
  validate({ body: checkInSchema }),
  registrationController.checkIn,
);
router.post(
  "/visits/emergency",
  requireLocation,
  requirePermission("emergency.register"),
  validate({ body: emergencyAdmitSchema }),
  registrationController.emergencyAdmit,
);
router.get("/visits/:id", seesVisits, params, registrationController.getVisit);
router.post(
  "/visits/:id/end",
  requireAnyPermission("registration.check_in", "encounters.manage"),
  validate({ params: idParamSchema, body: endVisitSchema }),
  registrationController.endVisit,
);

// Per-service permissions are checked in the service (see SERVICE_PERMISSIONS).
router.get("/queue", requireLocation, validate({ query: queueQuerySchema }), registrationController.queue);
router.post("/queue-entries/:id/call", requireLocation, params, registrationController.call);
router.post("/queue-entries/:id/start", requireLocation, params, registrationController.start);
router.post("/queue-entries/:id/requeue", requireLocation, params, registrationController.requeue);
router.post(
  "/queue-entries/:id/complete",
  requireLocation,
  validate({ params: idParamSchema, body: completeEntrySchema }),
  registrationController.complete,
);
router.post(
  "/queue-entries/:id/cancel",
  requireLocation,
  validate({ params: idParamSchema, body: cancelEntrySchema }),
  registrationController.cancel,
);

export default router;
