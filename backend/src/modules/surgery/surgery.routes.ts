import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { surgeryController } from "./surgery.controller.js";
import { createTheatreSchema, scheduleSurgerySchema, updateSurgeryStatusSchema } from "./surgery.validation.js";

const router = Router();

router.use("/surgery", authenticate, requireLocation);

router.get("/surgery/theatres", requirePermission("surgery.read"), surgeryController.getTheatres);
router.post(
  "/surgery/theatres",
  requirePermission("surgery.theatres.manage"),
  validate({ body: createTheatreSchema }),
  surgeryController.createTheatre,
);
router.get("/surgery/records", requirePermission("surgery.read"), surgeryController.getSurgeries);
router.post(
  "/surgery/records",
  requirePermission("surgery.schedule"),
  validate({ body: scheduleSurgerySchema }),
  surgeryController.scheduleSurgery,
);
// The theatre team moves an operation along; the service checks the privilege for each field.
router.patch(
  "/surgery/records/:id/status",
  requireAnyPermission("surgery.schedule", "surgery.notes.write", "surgery.anesthesia.write"),
  validate({ params: idParamSchema, body: updateSurgeryStatusSchema }),
  surgeryController.updateStatus,
);

export default router;
