import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { settingsController } from "./settings.controller.js";
import {
  createFacilitySchema,
  createLocationSchema,
  createSpecialtySchema,
  updateSpecialtySchema,
  listLocationsQuerySchema,
  locationRoutesSchema,
  updateFacilitySchema,
  updateLocationSchema,
} from "./settings.validation.js";

const router = Router();

router.use(["/facilities", "/locations", "/specialties"], authenticate);

// Staff managers need to read facilities and locations to assign them to users.
const canReadOrganization = requireAnyPermission("settings.read", "users.read");

router.get("/facilities", canReadOrganization, settingsController.listFacilities);
router.post(
  "/facilities",
  requirePermission("settings.manage"),
  validate({ body: createFacilitySchema }),
  settingsController.createFacility,
);
router.get("/facilities/:id", canReadOrganization, validate({ params: idParamSchema }), settingsController.getFacility);
router.patch(
  "/facilities/:id",
  requirePermission("settings.manage"),
  validate({ params: idParamSchema, body: updateFacilitySchema }),
  settingsController.updateFacility,
);

router.get("/locations", canReadOrganization, validate({ query: listLocationsQuerySchema }), settingsController.listLocations);
router.post(
  "/locations",
  requirePermission("settings.manage"),
  validate({ body: createLocationSchema }),
  settingsController.createLocation,
);
router.get("/locations/:id", canReadOrganization, validate({ params: idParamSchema }), settingsController.getLocation);
router.patch(
  "/locations/:id",
  requirePermission("settings.manage"),
  validate({ params: idParamSchema, body: updateLocationSchema }),
  settingsController.updateLocation,
);

router.get("/locations/:id/routes", canReadOrganization, validate({ params: idParamSchema }), settingsController.listRoutes);
router.put(
  "/locations/:id/routes",
  requirePermission("settings.manage"),
  validate({ params: idParamSchema, body: locationRoutesSchema }),
  settingsController.replaceRoutes,
);

// Reference data: anyone signed in may read it (nurses choose a needed specialty when sending patients on).
router.get("/specialties", settingsController.listSpecialties);
router.post(
  "/specialties",
  requirePermission("settings.manage"),
  validate({ body: createSpecialtySchema }),
  settingsController.createSpecialty,
);
router.patch(
  "/specialties/:id",
  requirePermission("settings.manage"),
  validate({ params: idParamSchema, body: updateSpecialtySchema }),
  settingsController.updateSpecialty,
);

export default router;
