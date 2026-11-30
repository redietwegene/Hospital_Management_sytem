import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { staffNameSelect } from "../users/users.types.js";

const surgeryInclude = {
  patient: { select: patientSummarySelect },
  theatre: true,
  primarySurgeon: { select: staffNameSelect },
  anesthesiologist: { select: staffNameSelect },
} satisfies Prisma.SurgeryRecordInclude;

export const surgeryRepository = {
  findTheatres: (facilityId: string, db: DbClient = prisma) =>
    db.operatingTheatre.findMany({ where: { facilityId, isActive: true }, orderBy: { name: "asc" } }),

  findTheatre: (id: string, db: DbClient = prisma) => db.operatingTheatre.findUnique({ where: { id } }),

  createTheatre: (data: Prisma.OperatingTheatreUncheckedCreateInput, db: DbClient = prisma) =>
    db.operatingTheatre.create({ data }),

  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({ where: { id }, select: { id: true, patientId: true, facilityId: true, status: true } }),

  findActiveUser: (id: string, db: DbClient = prisma) =>
    db.user.findFirst({ where: { id, status: "active" }, select: { id: true } }),

  findSurgeriesByFacility: (facilityId: string, db: DbClient = prisma) =>
    db.surgeryRecord.findMany({
      where: { theatre: { facilityId } },
      include: surgeryInclude,
      orderBy: { scheduledTime: "desc" },
      take: 50,
    }),

  findSurgery: (id: string, db: DbClient = prisma) =>
    db.surgeryRecord.findUnique({ where: { id }, include: { theatre: { select: { facilityId: true } } } }),

  createSurgery: (data: Prisma.SurgeryRecordUncheckedCreateInput, db: DbClient = prisma) =>
    db.surgeryRecord.create({ data, include: surgeryInclude }),

  updateSurgery: (id: string, data: Prisma.SurgeryRecordUncheckedUpdateInput, db: DbClient = prisma) =>
    db.surgeryRecord.update({ where: { id }, data, include: surgeryInclude }),
};
