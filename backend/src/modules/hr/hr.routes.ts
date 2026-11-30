import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import { hrController } from "./hr.controller.js";
import { assignShiftSchema, generatePayrollSchema } from "./hr.validation.js";

const router = Router();

router.use("/hr", authenticate);

// The roster is per facility, so it needs the location the user is working at.
router.get("/hr/shifts", requireLocation, requirePermission("hr.shifts.read"), hrController.getShifts);
router.post(
  "/hr/shifts",
  requireLocation,
  requirePermission("hr.shifts.manage"),
  validate({ body: assignShiftSchema }),
  hrController.assignShift,
);

// Salaries: only staff holding the payroll privileges.
router.get("/hr/payroll", requirePermission("hr.payroll.read"), hrController.getPayrollRecords);
router.post(
  "/hr/payroll",
  requirePermission("hr.payroll.manage"),
  validate({ body: generatePayrollSchema }),
  hrController.generatePayroll,
);

export default router;
