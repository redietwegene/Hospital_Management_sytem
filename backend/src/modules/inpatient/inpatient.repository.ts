import { DbClient, prisma } from "../../config/database.js";
import { BedStatus, Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";

export const inpatientRepository = {
  findWards: (facilityId: string, db: DbClient = prisma) =>
    db.ward.findMany({
      where: { facilityId, isActive: true },
      include: {
        beds: {
          where: { isActive: true },
          include: {
            admissions: {
              where: { dischargedAt: null },
              include: {
                patient: { select: patientSummarySelect },
                visit: { select: { id: true, type: true, status: true, startedAt: true } },
              },
            },
          },
          orderBy: { code: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),

  // Locks the bed row until the transaction ends, so two admissions can't take the same bed.
  lockBed: async (id: string, db: DbClient) => {
    const rows = await db.$queryRaw<{ id: string; status: BedStatus; is_active: boolean; facility_id: string }[]>`
      SELECT b."id", b."status", b."is_active", w."facility_id"
      FROM "beds" b JOIN "wards" w ON w."id" = b."ward_id"
      WHERE b."id" = ${id}::uuid
      FOR UPDATE OF b`;
    return rows[0] ?? null;
  },

  updateBedStatus: (id: string, status: BedStatus, db: DbClient = prisma) =>
    db.bed.update({ where: { id }, data: { status } }),

  hasCurrentAdmission: async (bedId: string, db: DbClient = prisma) =>
    Boolean(await db.admission.findFirst({ where: { bedId, dischargedAt: null }, select: { id: true } })),

  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({ where: { id }, select: { id: true, patientId: true, facilityId: true, status: true } }),

  findAdmissionByVisit: (visitId: string, db: DbClient = prisma) => db.admission.findUnique({ where: { visitId } }),

  findAdmission: (id: string, db: DbClient = prisma) =>
    db.admission.findUnique({ where: { id }, include: { visit: { select: { facilityId: true } } } }),

  createAdmission: (data: Prisma.AdmissionUncheckedCreateInput, db: DbClient = prisma) => db.admission.create({ data }),

  updateAdmission: (id: string, data: Prisma.AdmissionUncheckedUpdateInput, db: DbClient = prisma) =>
    db.admission.update({ where: { id }, data }),

  setVisitInpatient: (id: string, db: DbClient = prisma) => db.visit.update({ where: { id }, data: { type: "inpatient" } }),
};
