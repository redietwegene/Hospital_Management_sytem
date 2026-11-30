import { prisma } from "../../config/database.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { expandLoginLocations, isSelfOrDescendant } from "./location-tree.js";
import { settingsRepository } from "./settings.repository.js";
import { SessionLocation } from "./settings.types.js";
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

const validateSpecialty = async (specialtyId: string | null | undefined) => {
  if (!specialtyId) return;
  const specialty = await settingsRepository.findSpecialty(specialtyId);
  if (!specialty || !specialty.isActive) throw badRequest("INVALID_SPECIALTY", "Unknown or inactive specialty");
};

export const settingsService = {
  // ─── Facilities ───

  listFacilities: () => settingsRepository.listFacilities(),

  getFacility: async (id: string) => {
    const facility = await settingsRepository.findFacility(id);
    if (!facility) throw notFound("Facility");
    return facility;
  },

  createFacility: async (actor: AuthUser, input: CreateFacilityInput) => {
    if (await settingsRepository.existsFacilityCode(input.code)) {
      throw conflict("FACILITY_CODE_TAKEN", "A facility with this code already exists");
    }
    return prisma.$transaction(async (tx) => {
      const facility = await settingsRepository.createFacility(input, tx);
      await auditService.record(
        { action: "facility.created", entityType: "facility", entityId: facility.id, after: facility, actorId: actor.id },
        tx,
      );
      return facility;
    });
  },

  updateFacility: async (actor: AuthUser, id: string, input: UpdateFacilityInput) => {
    const before = await settingsService.getFacility(id);
    if (input.code && (await settingsRepository.existsFacilityCode(input.code, id))) {
      throw conflict("FACILITY_CODE_TAKEN", "A facility with this code already exists");
    }
    return prisma.$transaction(async (tx) => {
      const facility = await settingsRepository.updateFacility(id, input, tx);
      if ((await settingsRepository.countActiveFacilities(tx)) === 0) {
        throw conflict("LAST_FACILITY", "At least one facility must stay active");
      }
      await auditService.record(
        { action: "facility.updated", entityType: "facility", entityId: id, before, after: facility, actorId: actor.id },
        tx,
      );
      return facility;
    });
  },

  // ─── Specialties ───

  listSpecialties: async () =>
    (await settingsRepository.listSpecialties()).map(({ _count, ...s }) => ({ ...s, staffCount: _count.users })),

  createSpecialty: async (input: CreateSpecialtyInput) => {
    if (await settingsRepository.existsSpecialtyCode(input.code)) {
      throw conflict("SPECIALTY_CODE_TAKEN", "A specialty with this code already exists");
    }
    return prisma.$transaction(async (tx) => {
      const specialty = await settingsRepository.createSpecialty(input, tx);
      await auditService.record(
        { action: "specialty.created", entityType: "specialty", entityId: specialty.id, after: specialty },
        tx,
      );
      return specialty;
    });
  },

  // Specialties are deactivated rather than deleted: staff records still point to them.
  updateSpecialty: async (id: string, input: UpdateSpecialtyInput) => {
    const before = await settingsRepository.findSpecialty(id);
    if (!before) throw notFound("Specialty");
    if (input.code && (await settingsRepository.existsSpecialtyCode(input.code, id))) {
      throw conflict("SPECIALTY_CODE_TAKEN", "A specialty with this code already exists");
    }
    return prisma.$transaction(async (tx) => {
      const specialty = await settingsRepository.updateSpecialty(id, input, tx);
      await auditService.record(
        { action: "specialty.updated", entityType: "specialty", entityId: id, before, after: specialty },
        tx,
      );
      return specialty;
    });
  },

  // ─── Locations ───

  listLocations: (query: ListLocationsQuery) => settingsRepository.listLocations(query),

  getLocation: async (id: string) => {
    const location = await settingsRepository.findLocation(id);
    if (!location) throw notFound("Location");
    return location;
  },

  createLocation: async (actor: AuthUser, input: CreateLocationInput) => {
    const facility = await settingsRepository.findFacility(input.facilityId);
    if (!facility) throw badRequest("INVALID_FACILITY", "Facility does not exist");

    if (input.parentId) {
      const parent = await settingsRepository.findLocation(input.parentId);
      if (!parent || parent.facilityId !== input.facilityId) {
        throw badRequest("INVALID_PARENT", "Parent location must belong to the same facility");
      }
      if (!parent.isActive) throw badRequest("INVALID_PARENT", "Parent location is inactive");
    }
    await validateSpecialty(input.specialtyId);
    if (await settingsRepository.existsLocationCode(input.facilityId, input.code)) {
      throw conflict("LOCATION_CODE_TAKEN", "A location with this code already exists in this facility");
    }

    return prisma.$transaction(async (tx) => {
      const location = await settingsRepository.createLocation(
        { ...input, createdBy: actor.id, updatedBy: actor.id },
        tx,
      );
      await auditService.record(
        { action: "location.created", entityType: "location", entityId: location.id, after: location },
        tx,
      );
      return location;
    });
  },

  updateLocation: async (actor: AuthUser, id: string, input: UpdateLocationInput) => {
    const before = await settingsService.getLocation(id);

    if (input.parentId) {
      const parent = await settingsRepository.findLocation(input.parentId);
      if (!parent || parent.facilityId !== before.facilityId) {
        throw badRequest("INVALID_PARENT", "Parent location must belong to the same facility");
      }
      const tree = await settingsRepository.listTree(before.facilityId);
      if (isSelfOrDescendant(tree, id, input.parentId)) {
        throw badRequest("INVALID_PARENT", "A location cannot be moved inside itself");
      }
    }
    if (input.specialtyId !== before.specialtyId) await validateSpecialty(input.specialtyId);
    if (input.code && (await settingsRepository.existsLocationCode(before.facilityId, input.code, id))) {
      throw conflict("LOCATION_CODE_TAKEN", "A location with this code already exists in this facility");
    }
    if (input.isActive === false && before.isActive && (await settingsRepository.countActiveChildren(id)) > 0) {
      throw conflict("LOCATION_HAS_ACTIVE_CHILDREN", "Deactivate the locations inside it first");
    }

    return prisma.$transaction(async (tx) => {
      const location = await settingsRepository.updateLocation(id, { ...input, updatedBy: actor.id }, tx);
      await auditService.record(
        { action: "location.updated", entityType: "location", entityId: id, before, after: location },
        tx,
      );
      return location;
    });
  },

  listRoutes: async (locationId: string) => {
    await settingsService.getLocation(locationId);
    return settingsRepository.listRoutes(locationId);
  },

  // Each destination must be active, in the same facility and offer the chosen service.
  replaceRoutes: async (locationId: string, input: LocationRoutesInput) => {
    const from = await settingsService.getLocation(locationId);
    const targets = new Map(
      (await settingsRepository.findLocationsByIds([...new Set(input.routes.map((r) => r.toLocationId))])).map((l) => [l.id, l]),
    );
    for (const route of input.routes) {
      const target = targets.get(route.toLocationId);
      if (!target || !target.isActive || target.facilityId !== from.facilityId) {
        throw badRequest("INVALID_DESTINATION", "Routes must point to active locations in the same facility");
      }
      if (!target.services.includes(route.service)) {
        throw badRequest("INVALID_DESTINATION", `${target.name} does not offer this service`);
      }
    }
    const before = await settingsRepository.listRoutes(locationId);
    await prisma.$transaction(async (tx) => {
      await settingsRepository.replaceRoutes(locationId, input.routes, tx);
      await auditService.record(
        { action: "location.routes.updated", entityType: "location", entityId: locationId, before, after: input.routes },
        tx,
      );
    });
    return settingsRepository.listRoutes(locationId);
  },

  // ─── Sign-in locations (used by auth) ───

  // Login locations the user may choose, with facility details.
  allowedLoginLocations: async (user: { allLocations: boolean; locationIds: string[] }): Promise<SessionLocation[]> => {
    if (!user.allLocations && user.locationIds.length === 0) return [];
    const tree = await settingsRepository.listTree();
    const allowed = expandLoginLocations(tree, user.locationIds, user.allLocations);
    return allowed.length === 0 ? [] : settingsRepository.findSessionLocations(allowed.map((l) => l.id));
  },
};
