import { DbClient, prisma } from "../../config/database.js";
import { AmbulanceStatus, Prisma } from "../../generated/prisma/client.js";
import { staffNameSelect } from "../users/users.types.js";

const dispatchInclude = { ambulance: true, driver: { select: staffNameSelect } } satisfies Prisma.AmbulanceDispatchInclude;

export const ambulanceRepository = {
  findAmbulances: (facilityId: string, db: DbClient = prisma) =>
    db.ambulance.findMany({ where: { facilityId, isActive: true }, orderBy: { vehicleNumber: "asc" } }),

  createAmbulance: (data: Prisma.AmbulanceUncheckedCreateInput, db: DbClient = prisma) => db.ambulance.create({ data }),

  // Locks the vehicle row so two dispatchers can't send the same ambulance at once.
  lockAmbulance: async (id: string, db: DbClient) => {
    const rows = await db.$queryRaw<{ id: string; facility_id: string; status: AmbulanceStatus; is_active: boolean }[]>`
      SELECT "id", "facility_id", "status", "is_active" FROM "ambulances" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  },

  findActiveUser: (id: string, db: DbClient = prisma) =>
    db.user.findFirst({ where: { id, status: "active" }, select: { id: true } }),

  findDispatches: (facilityId: string, db: DbClient = prisma) =>
    db.ambulanceDispatch.findMany({
      where: { ambulance: { facilityId } },
      include: dispatchInclude,
      orderBy: { dispatchTime: "desc" },
      take: 50,
    }),

  findDispatch: (id: string, db: DbClient = prisma) =>
    db.ambulanceDispatch.findUnique({ where: { id }, include: { ambulance: { select: { facilityId: true } } } }),

  createDispatch: (data: Prisma.AmbulanceDispatchUncheckedCreateInput, db: DbClient = prisma) =>
    db.ambulanceDispatch.create({ data, include: dispatchInclude }),

  updateDispatch: (id: string, data: Prisma.AmbulanceDispatchUncheckedUpdateInput, db: DbClient = prisma) =>
    db.ambulanceDispatch.update({ where: { id }, data, include: dispatchInclude }),

  updateAmbulanceStatus: (id: string, status: AmbulanceStatus, db: DbClient = prisma) =>
    db.ambulance.update({ where: { id }, data: { status } }),
};
