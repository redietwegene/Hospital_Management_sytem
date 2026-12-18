import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { staffNameSelect } from "../users/users.types.js";

const appointmentInclude = {
  patient: { select: patientSummarySelect },
  provider: { select: staffNameSelect },
  specialty: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentInclude;

export const appointmentsRepository = {
  findForFacility: (facilityId: string, startDate: Date, endDate: Date, db: DbClient = prisma) =>
    db.appointment.findMany({
      where: { facilityId, startTime: { gte: startDate, lte: endDate } },
      include: appointmentInclude,
      orderBy: { startTime: "asc" },
    }),

  findForPatient: (patientId: string, db: DbClient = prisma) =>
    db.appointment.findMany({ where: { patientId }, include: appointmentInclude, orderBy: { startTime: "desc" } }),

  find: (id: string, db: DbClient = prisma) => db.appointment.findUnique({ where: { id } }),

  patientExists: async (id: string, db: DbClient = prisma) => Boolean(await db.patient.findUnique({ where: { id }, select: { id: true } })),

  findActiveUser: (id: string, db: DbClient = prisma) =>
    db.user.findFirst({ where: { id, status: "active" }, select: { id: true } }),

  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({ where: { id }, select: { id: true, patientId: true, facilityId: true } }),

  create: (data: Prisma.AppointmentUncheckedCreateInput, db: DbClient = prisma) =>
    db.appointment.create({ data, include: appointmentInclude }),

  // Moves a booked appointment to checked in; false if someone else already changed it.
  claimForCheckIn: async (id: string, patientId: string, db: DbClient) =>
    (await db.appointment.updateMany({ where: { id, status: "scheduled" }, data: { status: "checked_in", patientId } })).count === 1,

  update: (id: string, data: Prisma.AppointmentUncheckedUpdateInput, db: DbClient = prisma) =>
    db.appointment.update({ where: { id }, data, include: appointmentInclude }),
};
