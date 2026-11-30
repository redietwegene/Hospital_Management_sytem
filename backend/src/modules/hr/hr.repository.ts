import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { staffNameSelect } from "../users/users.types.js";

const shiftInclude = {
  user: { select: staffNameSelect },
  ward: { select: { id: true, name: true } },
} satisfies Prisma.ShiftRosterInclude;

export const hrRepository = {
  findShifts: (facilityId: string, db: DbClient = prisma) =>
    db.shiftRoster.findMany({ where: { facilityId }, include: shiftInclude, orderBy: { startTime: "desc" }, take: 100 }),

  findActiveUser: (id: string, db: DbClient = prisma) =>
    db.user.findFirst({ where: { id, status: "active" }, select: { id: true } }),

  findWard: (id: string, db: DbClient = prisma) => db.ward.findUnique({ where: { id }, select: { id: true, facilityId: true } }),

  assignShift: (data: Prisma.ShiftRosterUncheckedCreateInput, db: DbClient = prisma) =>
    db.shiftRoster.create({ data, include: shiftInclude }),

  findPayrollRecords: (db: DbClient = prisma) =>
    db.payrollRecord.findMany({ include: { user: { select: staffNameSelect } }, orderBy: { periodStart: "desc" }, take: 100 }),

  createPayrollRecord: (data: Prisma.PayrollRecordUncheckedCreateInput, db: DbClient = prisma) =>
    db.payrollRecord.create({ data, include: { user: { select: staffNameSelect } } }),
};
