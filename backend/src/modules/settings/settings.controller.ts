import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { settingsService } from "./settings.service.js";
import {
  CreateFacilityInput,
  CreateLocationInput,
  CreateSpecialtyInput,
  UpdateSpecialtyInput,
  ListLocationsQuery,
  LocationRoutesInput,
  UpdateFacilityInput,
  UpdateLocationInput,
} from "./settings.validation.js";

type IdParams = { id: string };

export const settingsController = {
  listFacilities: async (_req: Request, res: Response) => {
    ok(res, await settingsService.listFacilities());
  },

  getFacility: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.getFacility(req.params.id));
  },

  createFacility: async (req: Request, res: Response) => {
    created(res, await settingsService.createFacility(req.user!, req.body as CreateFacilityInput));
  },

  updateFacility: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.updateFacility(req.user!, req.params.id, req.body as UpdateFacilityInput));
  },

  listSpecialties: async (_req: Request, res: Response) => {
    ok(res, await settingsService.listSpecialties());
  },

  createSpecialty: async (req: Request, res: Response) => {
    created(res, await settingsService.createSpecialty(req.body as CreateSpecialtyInput));
  },

  updateSpecialty: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.updateSpecialty(req.params.id, req.body as UpdateSpecialtyInput));
  },

  listLocations: async (req: Request, res: Response) => {
    ok(res, await settingsService.listLocations(req.query as unknown as ListLocationsQuery));
  },

  getLocation: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.getLocation(req.params.id));
  },

  createLocation: async (req: Request, res: Response) => {
    created(res, await settingsService.createLocation(req.user!, req.body as CreateLocationInput));
  },

  listRoutes: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.listRoutes(req.params.id));
  },

  replaceRoutes: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.replaceRoutes(req.params.id, req.body as LocationRoutesInput));
  },

  updateLocation: async (req: Request<IdParams>, res: Response) => {
    ok(res, await settingsService.updateLocation(req.user!, req.params.id, req.body as UpdateLocationInput));
  },
};
