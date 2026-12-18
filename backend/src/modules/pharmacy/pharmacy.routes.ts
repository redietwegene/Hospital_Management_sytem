import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { pharmacyController } from "./pharmacy.controller.js";
import {
  addInventorySchema,
  administerMedicationSchema,
  createMedicationOrderSchema,
  createMedicationSchema,
  listMedicationsQuerySchema,
  updateMedicationSchema,
  dispenseMedicationSchema,
  patientIdParamSchema,
  visitIdParamSchema,
} from "./pharmacy.validation.js";

const router = Router();

// Who may see a patient's medication orders: clinicians, pharmacy, and nurses giving the doses.
const readsOrders = requireAnyPermission("clinical.read", "pharmacy.prescriptions.read", "inpatient.medication.administer");

router.use("/pharmacy", authenticate);

// The formulary is reference data every clinician needs when prescribing.
router.get("/pharmacy/medications", validate({ query: listMedicationsQuerySchema }), pharmacyController.getMedications);
const managesFormulary = requirePermission("pharmacy.formulary.manage");
router.post("/pharmacy/medications", managesFormulary, validate({ body: createMedicationSchema }), pharmacyController.createMedication);
router.patch(
  "/pharmacy/medications/:id",
  managesFormulary,
  validate({ params: idParamSchema, body: updateMedicationSchema }),
  pharmacyController.updateMedication,
);

// The pharmacy's queue of prescriptions to fill at this facility.
router.get(
  "/pharmacy/orders/pending",
  requireLocation,
  requireAnyPermission("pharmacy.prescriptions.read", "pharmacy.dispense"),
  pharmacyController.getPendingOrders,
);
router.get("/pharmacy/visits/:visitId/orders", readsOrders, validate({ params: visitIdParamSchema }), pharmacyController.getOrdersByVisit);
router.get(
  "/pharmacy/patients/:patientId/orders",
  readsOrders,
  validate({ params: patientIdParamSchema }),
  pharmacyController.getOrdersByPatient,
);
router.post(
  "/pharmacy/orders",
  requirePermission("clinical.prescriptions.create"),
  validate({ body: createMedicationOrderSchema }),
  pharmacyController.createOrder,
);
router.post(
  "/pharmacy/administrations",
  requirePermission("inpatient.medication.administer"),
  validate({ body: administerMedicationSchema }),
  pharmacyController.administer,
);

// Stock belongs to the facility of the location the user is working at.
router.get(
  "/pharmacy/inventory",
  requireLocation,
  requireAnyPermission("inventory.read", "pharmacy.dispense"),
  pharmacyController.getInventory,
);
router.post(
  "/pharmacy/inventory",
  requireLocation,
  requirePermission("inventory.receive"),
  validate({ body: addInventorySchema }),
  pharmacyController.addInventory,
);
router.get(
  "/pharmacy/dispenses",
  requireLocation,
  requireAnyPermission("pharmacy.dispense", "pharmacy.prescriptions.read"),
  pharmacyController.getDispenses,
);
router.post(
  "/pharmacy/dispenses",
  requireLocation,
  requirePermission("pharmacy.dispense"),
  validate({ body: dispenseMedicationSchema }),
  pharmacyController.dispenseMedication,
);

export default router;
