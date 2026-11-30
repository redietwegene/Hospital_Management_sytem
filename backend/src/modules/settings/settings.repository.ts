import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { locationSelect, sessionLocationSelect } from "./settings.types.js";
import { ListLocationsQuery } from "./settings.validation.js";

export const settingsRepository = {
  // ─── Facilities ───

  listFacilities: () => prisma.facility.findMany({ orderBy: { name: "asc" } }),

  findFacility: (id: string) => prisma.facility.findUnique({ where: { id } }),

  existsFacilityCode: async (code: string, excludeId?: string) =>
    (await prisma.facility.count({ where: { code, id: excludeId ? { not: excludeId } : undefined } })) > 0,

  countActiveFacilities: (db: DbClient) => db.facility.count({ where: { isActive: true } }),

  createFacility: (data: Prisma.FacilityCreateInput, db: DbClient) => db.facility.create({ data }),

  updateFacility: (id: string, data: Prisma.FacilityUpdateInput, db: DbClient) =>
    db.facility.update({ where: { id }, data }),

  // ─── Specialties ───

  listSpecialties: () =>
    prisma.specialty.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { users: true } } },
    }),

  findSpecialty: (id: string) => prisma.specialty.findUnique({ where: { id } }),

  existsSpecialtyCode: async (code: string, excludeId?: string) =>
    (await prisma.specialty.count({ where: { code, id: excludeId ? { not: excludeId } : undefined } })) > 0,

  createSpecialty: (data: Prisma.SpecialtyCreateInput, db: DbClient) => db.specialty.create({ data }),

  updateSpecialty: (id: string, data: Prisma.SpecialtyUpdateInput, db: DbClient) =>
    db.specialty.update({ where: { id }, data }),

  // ─── Locations ───

  listLocations: (query: ListLocationsQuery) =>
    prisma.location.findMany({
      where: { facilityId: query.facilityId, isActive: query.includeInactive ? undefined : true },
      select: locationSelect,
      orderBy: [{ name: "asc" }],
    }),

  // Every location of a facility (or all facilities), active or not — used for tree checks.
  listTree: (facilityId?: string) =>
    prisma.location.findMany({
      where: { facilityId, facility: { isActive: true } },
      select: { id: true, parentId: true, isLoginLocation: true, isActive: true, facilityId: true },
    }),

  findLocation: (id: string) => prisma.location.findUnique({ where: { id }, select: locationSelect }),

  findSessionLocations: (ids: string[]) =>
    prisma.location.findMany({
      where: { id: { in: ids } },
      select: sessionLocationSelect,
      orderBy: [{ facility: { name: "asc" } }, { name: "asc" }],
    }),

  findActiveSessionLocation: (id: string) =>
    prisma.location.findFirst({ where: { id, isActive: true, facility: { isActive: true } }, select: sessionLocationSelect }),

  existsLocationCode: async (facilityId: string, code: string, excludeId?: string) =>
    (await prisma.location.count({
      where: { facilityId, code, id: excludeId ? { not: excludeId } : undefined },
    })) > 0,

  listRoutes: (fromLocationId: string) =>
    prisma.locationRoute.findMany({
      where: { fromLocationId },
      orderBy: { sortOrder: "asc" },
      include: { to: { select: { id: true, name: true } } },
    }),

  replaceRoutes: async (
    fromLocationId: string,
    routes: { toLocationId: string; service: Prisma.LocationRouteUncheckedCreateInput["service"]; minAgeYears?: number | null; maxAgeYears?: number | null }[],
    db: DbClient,
  ) => {
    await db.locationRoute.deleteMany({ where: { fromLocationId } });
    await db.locationRoute.createMany({ data: routes.map((r, sortOrder) => ({ ...r, fromLocationId, sortOrder })) });
  },

  findLocationsByIds: (ids: string[]) =>
    prisma.location.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, facilityId: true, services: true, isActive: true } }),

  countActiveChildren: (id: string) => prisma.location.count({ where: { parentId: id, isActive: true } }),

  createLocation: (data: Prisma.LocationUncheckedCreateInput, db: DbClient) =>
    db.location.create({ data, select: locationSelect }),

  updateLocation: (id: string, data: Prisma.LocationUncheckedUpdateInput, db: DbClient) =>
    db.location.update({ where: { id }, data, select: locationSelect }),
};
