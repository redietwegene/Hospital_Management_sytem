import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { clinicalController } from "./clinical.controller.js";
import {
  addDiagnosisSchema,
  createTestSchema,
  diagnosisCodeQuerySchema,
  importCodesSchema,
  listTestsQuerySchema,
  noteSchema,
  orderPaymentSchema,
  placeOrderSchema,
  updateDiagnosisSchema,
  updateTestSchema,
} from "./clinical.validation.js";

const router = Router();

// ─── Consultation ───
router.get(
  "/visits/:id/chart",
  authenticate,
  requirePermission("clinical.read"),
  validate({ params: idParamSchema }),
  clinicalController.chart,
);
router.put(
  "/visits/:id/notes/mine",
  authenticate,
  requireLocation,
  requirePermission("clinical.notes.write"),
  validate({ params: idParamSchema, body: noteSchema }),
  clinicalController.saveNote,
);

// ─── Diagnoses ───
router.get(
  "/diagnosis-codes",
  authenticate,
  requireAnyPermission("clinical.diagnoses.write", "clinical.read"),
  validate({ query: diagnosisCodeQuerySchema }),
  clinicalController.searchCodes,
);
router.post(
  "/diagnosis-codes/import",
  authenticate,
  requirePermission("settings.manage"),
  validate({ body: importCodesSchema }),
  clinicalController.importCodes,
);
router.post(
  "/visits/:id/diagnoses",
  authenticate,
  requirePermission("clinical.diagnoses.write"),
  validate({ params: idParamSchema, body: addDiagnosisSchema }),
  clinicalController.addDiagnosis,
);
router.patch(
  "/diagnoses/:id",
  authenticate,
  requirePermission("clinical.diagnoses.write"),
  validate({ params: idParamSchema, body: updateDiagnosisSchema }),
  clinicalController.updateDiagnosis,
);
router.delete(
  "/diagnoses/:id",
  authenticate,
  requirePermission("clinical.diagnoses.write"),
  validate({ params: idParamSchema }),
  clinicalController.removeDiagnosis,
);

// ─── Test catalog (lab tests and imaging studies with their prices) ───
router.get(
  "/orderable-tests",
  authenticate,
  requireAnyPermission(
    "clinical.orders.create",
    "clinical.read",
    "lab.worklist.read",
    "radiology.worklist.read",
    "lab.catalog.manage",
    "radiology.catalog.manage",
    "billing.price_lists.manage",
  ),
  validate({ query: listTestsQuerySchema }),
  clinicalController.listTests,
);
router.post(
  "/orderable-tests",
  authenticate,
  requireAnyPermission("lab.catalog.manage", "radiology.catalog.manage", "billing.price_lists.manage"),
  validate({ body: createTestSchema }),
  clinicalController.createTest,
);
router.patch(
  "/orderable-tests/:id",
  authenticate,
  requireAnyPermission("lab.catalog.manage", "radiology.catalog.manage", "billing.price_lists.manage"),
  validate({ params: idParamSchema, body: updateTestSchema }),
  clinicalController.updateTest,
);

// Whether cash patients pay for tests before they are done.
router.get(
  "/billing/order-payment",
  authenticate,
  requireAnyPermission("billing.read", "billing.price_lists.manage"),
  clinicalController.getOrderPayment,
);
router.put(
  "/billing/order-payment",
  authenticate,
  requirePermission("billing.price_lists.manage"),
  validate({ body: orderPaymentSchema }),
  clinicalController.setOrderPayment,
);

// ─── Orders ───
router.post(
  "/visits/:id/orders",
  authenticate,
  requireLocation,
  requirePermission("clinical.orders.create"),
  validate({ params: idParamSchema, body: placeOrderSchema }),
  clinicalController.placeOrder,
);

export default router;
