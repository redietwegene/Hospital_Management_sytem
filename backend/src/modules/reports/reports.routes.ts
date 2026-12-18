import { NextFunction, Request, Response, Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import { forbidden } from "../../utils/errors.js";
import { canSeeMoney } from "../billing/billing.access.js";
import { reportsController } from "./reports.controller.js";
import { reportRangeSchema } from "./reports.validation.js";

const router = Router();
const range = validate({ query: reportRangeSchema });

// Reports cover the facility the user is signed in at.
router.use("/reports", authenticate, requireLocation);

// Money is for billing staff only, even with the financial-reports privilege.
const seesMoney = (req: Request, _res: Response, next: NextFunction) => {
  if (!canSeeMoney(req.user!)) throw forbidden();
  next();
};

router.get("/reports/attendance", requirePermission("reports.operational"), range, reportsController.attendance);
router.get("/reports/diagnoses", requirePermission("reports.clinical"), range, reportsController.diagnoses);
router.get("/reports/cashier", requirePermission("reports.financial"), seesMoney, range, reportsController.cashier);

export default router;
