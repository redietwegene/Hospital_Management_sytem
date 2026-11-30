import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import { auditController } from "./audit.controller.js";
import { listAuditLogsQuerySchema } from "./audit.validation.js";

const router = Router();

router.get(
  "/audit-logs",
  authenticate,
  requirePermission("audit.read"),
  validate({ query: listAuditLogsQuerySchema }),
  auditController.list,
);

export default router;
