import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { ambulanceController } from "./ambulance.controller.js";
import { createAmbulanceSchema, dispatchAmbulanceSchema, updateDispatchStatusSchema } from "./ambulance.validation.js";

const router = Router();

router.use("/ambulance", authenticate, requireLocation);

router.get("/ambulance/vehicles", requirePermission("ambulance.read"), ambulanceController.getAmbulances);
router.post(
  "/ambulance/vehicles",
  requirePermission("ambulance.fleet.manage"),
  validate({ body: createAmbulanceSchema }),
  ambulanceController.createAmbulance,
);
router.get("/ambulance/dispatches", requirePermission("ambulance.read"), ambulanceController.getDispatches);
router.post(
  "/ambulance/dispatches",
  requirePermission("ambulance.dispatch"),
  validate({ body: dispatchAmbulanceSchema }),
  ambulanceController.dispatchAmbulance,
);
router.patch(
  "/ambulance/dispatches/:id/status",
  requirePermission("ambulance.dispatch"),
  validate({ params: idParamSchema, body: updateDispatchStatusSchema }),
  ambulanceController.updateDispatchStatus,
);

export default router;
