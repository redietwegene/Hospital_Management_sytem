import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { triageController } from "./triage.controller.js";
import { recordTriageSchema } from "./triage.validation.js";

const router = Router();

router.post(
  "/visits/:id/triage",
  authenticate,
  requireLocation,
  requirePermission("triage.record"),
  validate({ params: idParamSchema, body: recordTriageSchema }),
  triageController.record,
);
router.get(
  "/visits/:id/triage",
  authenticate,
  requireAnyPermission("triage.read", "triage.record", "clinical.read"),
  validate({ params: idParamSchema }),
  triageController.list,
);

export default router;
