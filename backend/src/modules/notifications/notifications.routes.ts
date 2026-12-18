import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { notificationsController } from "./notifications.controller.js";
import { gatewaySchema, outboxQuerySchema, templatesSchema, testSmsSchema } from "./notifications.validation.js";

const router = Router();

// SMS settings and the outbox (patients' phone numbers and messages): system administrators only.
router.use("/notifications", authenticate, requirePermission("settings.manage"));

router.get("/notifications/sms/gateway", notificationsController.getGateway);
router.put("/notifications/sms/gateway", validate({ body: gatewaySchema }), notificationsController.saveGateway);
router.get("/notifications/sms/templates", notificationsController.getTemplates);
router.put("/notifications/sms/templates", validate({ body: templatesSchema }), notificationsController.saveTemplates);
router.post("/notifications/sms/test", validate({ body: testSmsSchema }), notificationsController.sendTest);
router.get("/notifications/sms/outbox", validate({ query: outboxQuerySchema }), notificationsController.outbox);
router.post("/notifications/sms/outbox/:id/retry", validate({ params: idParamSchema }), notificationsController.retry);

export default router;
