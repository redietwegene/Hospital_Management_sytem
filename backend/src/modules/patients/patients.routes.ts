import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { patientsController } from "./patients.controller.js";
import {
  createPatientSchema,
  duplicatesQuerySchema,
  searchPatientsQuerySchema,
  updatePatientSchema,
} from "./patients.validation.js";

const router = Router();

router.use(["/patients", "/patient-identifier-types"], authenticate);

router.get("/patient-identifier-types", requireAnyPermission("patients.read", "patients.create"), patientsController.identifierTypes);

router.get("/patients", requirePermission("patients.read"), validate({ query: searchPatientsQuerySchema }), patientsController.search);
router.get(
  "/patients/duplicates",
  requirePermission("patients.create"),
  validate({ query: duplicatesQuerySchema }),
  patientsController.duplicates,
);
router.post("/patients", requirePermission("patients.create"), validate({ body: createPatientSchema }), patientsController.create);
router.get("/patients/:id", requirePermission("patients.read"), validate({ params: idParamSchema }), patientsController.get);
router.get("/patients/:id/visits", requirePermission("patients.read"), validate({ params: idParamSchema }), patientsController.visits);
router.patch(
  "/patients/:id",
  requirePermission("patients.update"),
  validate({ params: idParamSchema, body: updatePatientSchema }),
  patientsController.update,
);

export default router;
