import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { pharmacyService } from "./pharmacy.service.js";
import {
  AddInventoryInput,
  AdministerMedicationInput,
  CreateMedicationOrderInput,
  DispenseMedicationInput,
} from "./pharmacy.validation.js";

// Bodies and params are already parsed by the `validate` middleware on each route.
export const pharmacyController = {
  getMedications: async (_req: Request, res: Response) => {
    ok(res, await pharmacyService.getMedications());
  },
  getPendingOrders: async (req: Request, res: Response) => {
    ok(res, await pharmacyService.getPendingOrders(req.location!));
  },
  getOrdersByVisit: async (req: Request<{ visitId: string }>, res: Response) => {
    ok(res, await pharmacyService.getOrdersByVisit(req.params.visitId));
  },
  getOrdersByPatient: async (req: Request<{ patientId: string }>, res: Response) => {
    ok(res, await pharmacyService.getOrdersByPatient(req.params.patientId));
  },
  createOrder: async (req: Request, res: Response) => {
    created(res, await pharmacyService.createOrder(req.user!, req.body as CreateMedicationOrderInput));
  },
  administer: async (req: Request, res: Response) => {
    ok(res, await pharmacyService.administer(req.user!, req.body as AdministerMedicationInput));
  },
  getInventory: async (req: Request, res: Response) => {
    ok(res, await pharmacyService.getInventory(req.user!, req.location!));
  },
  addInventory: async (req: Request, res: Response) => {
    created(res, await pharmacyService.addInventory(req.user!, req.location!, req.body as AddInventoryInput));
  },
  getDispenses: async (req: Request, res: Response) => {
    ok(res, await pharmacyService.getDispenses(req.location!));
  },
  dispenseMedication: async (req: Request, res: Response) => {
    created(res, await pharmacyService.dispenseMedication(req.user!, req.location!, req.body as DispenseMedicationInput));
  },
};
