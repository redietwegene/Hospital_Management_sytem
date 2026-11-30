import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { diagnosticsController } from "./diagnostics.controller.js";
import { cancelItemSchema, resultsSchema, worklistQuerySchema } from "./diagnostics.validation.js";

// Lab and radiology work. Privileges depend on the test's category (lab.* or radiology.*) and are
// checked in the service.
const router = Router();

router.get(
  "/diagnostics/worklist",
  authenticate,
  requireLocation,
  validate({ query: worklistQuerySchema }),
  diagnosticsController.worklist,
);
router.post(
  "/order-items/:id/collect",
  authenticate,
  requireLocation,
  validate({ params: idParamSchema }),
  diagnosticsController.collect,
);
router.put(
  "/order-items/:id/results",
  authenticate,
  requireLocation,
  validate({ params: idParamSchema, body: resultsSchema }),
  diagnosticsController.saveResults,
);
router.post(
  "/order-items/:id/verify",
  authenticate,
  requireLocation,
  validate({ params: idParamSchema }),
  diagnosticsController.verify,
);
router.post(
  "/order-items/:id/cancel",
  authenticate,
  validate({ params: idParamSchema, body: cancelItemSchema }),
  diagnosticsController.cancel,
);

export default router;
