import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { inpatientController } from "./inpatient.controller.js";
import { admitPatientSchema, dischargePatientSchema, transferPatientSchema, updateBedStatusSchema } from "./inpatient.validation.js";

const router = Router();

router.use("/inpatient", authenticate, requireLocation);

router.get("/inpatient/wards", requirePermission("inpatient.read"), inpatientController.getWards);
router.post("/inpatient/admit", requirePermission("inpatient.admit"), validate({ body: admitPatientSchema }), inpatientController.admitPatient);
router.post(
  "/inpatient/admissions/:id/transfer",
  requirePermission("inpatient.transfer"),
  validate({ params: idParamSchema, body: transferPatientSchema }),
  inpatientController.transferPatient,
);
router.post(
  "/inpatient/admissions/:id/discharge",
  requirePermission("inpatient.discharge"),
  validate({ params: idParamSchema, body: dischargePatientSchema }),
  inpatientController.dischargePatient,
);
// Marking a bed clean / out of service: ward staff who move patients, or whoever sets up beds.
router.patch(
  "/inpatient/beds/:id/status",
  requireAnyPermission("inpatient.beds.manage", "inpatient.transfer", "inpatient.discharge"),
  validate({ params: idParamSchema, body: updateBedStatusSchema }),
  inpatientController.updateBedStatus,
);

export default router;
