import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { staffNameSelect } from "../users/users.types.js";

const orderInclude = {
  medication: true,
  administrations: { orderBy: { scheduledTime: "asc" } },
} satisfies Prisma.MedicationOrderInclude;

export const pharmacyRepository = {
  findMedications: (includeInactive = false, db: DbClient = prisma) =>
    db.medication.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),

  findMedicationByCode: (code: string, db: DbClient = prisma) => db.medication.findUnique({ where: { code } }),

  createMedication: (data: Prisma.MedicationCreateInput, db: DbClient = prisma) => db.medication.create({ data }),

  updateMedication: (id: string, data: Prisma.MedicationUpdateInput, db: DbClient = prisma) =>
    db.medication.update({ where: { id }, data }),

  findMedication: (id: string, db: DbClient = prisma) => db.medication.findUnique({ where: { id } }),

  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({ where: { id }, select: { id: true, patientId: true, facilityId: true, status: true } }),

  findOrder: (id: string, db: DbClient = prisma) => db.medicationOrder.findUnique({ where: { id } }),

  findOrdersByVisit: (visitId: string, db: DbClient = prisma) =>
    db.medicationOrder.findMany({ where: { visitId }, include: orderInclude, orderBy: { prescribedAt: "desc" } }),

  findOrdersByPatient: (patientId: string, db: DbClient = prisma) =>
    db.medicationOrder.findMany({ where: { patientId }, include: orderInclude, orderBy: { prescribedAt: "desc" } }),

  // Prescriptions the pharmacy still has to fill: active orders on open visits of this facility,
  // oldest first. Partly dispensed ones stay in the list until they are completed.
  findPendingOrders: (facilityId: string, db: DbClient = prisma) =>
    db.medicationOrder.findMany({
      where: { status: "active", visit: { facilityId, status: "active" } },
      include: {
        medication: true,
        patient: { select: patientSummarySelect },
        visit: { select: { id: true, type: true } },
        dispenses: { select: { quantity: true } },
      },
      orderBy: { prescribedAt: "asc" },
      take: 200,
    }),

  findStaffNames: (ids: string[], db: DbClient = prisma) =>
    db.user.findMany({ where: { id: { in: ids } }, select: staffNameSelect }),

  createOrder: (data: Prisma.MedicationOrderUncheckedCreateInput, db: DbClient = prisma) =>
    db.medicationOrder.create({ data }),

  updateOrderStatus: (id: string, status: "completed", db: DbClient = prisma) =>
    db.medicationOrder.update({ where: { id }, data: { status } }),

  createAdministrations: (data: Prisma.MedicationAdministrationCreateManyInput[], db: DbClient = prisma) =>
    db.medicationAdministration.createMany({ data }),

  findAdministration: (orderId: string, scheduledTime: Date, db: DbClient = prisma) =>
    db.medicationAdministration.findFirst({ where: { orderId, scheduledTime } }),

  createAdministration: (data: Prisma.MedicationAdministrationUncheckedCreateInput, db: DbClient = prisma) =>
    db.medicationAdministration.create({ data }),

  updateAdministration: (id: string, data: Prisma.MedicationAdministrationUncheckedUpdateInput, db: DbClient = prisma) =>
    db.medicationAdministration.update({ where: { id }, data }),

  findInventory: (facilityId: string, db: DbClient = prisma) =>
    db.medicationInventory.findMany({
      where: { facilityId },
      include: { medication: true },
      orderBy: { expiryDate: "asc" },
    }),

  findBatch: (facilityId: string, medicationId: string, batchNumber: string, db: DbClient = prisma) =>
    db.medicationInventory.findUnique({ where: { facilityId_medicationId_batchNumber: { facilityId, medicationId, batchNumber } } }),

  // Adding stock for a batch already on the shelf tops it up instead of failing as a duplicate.
  receiveStock: (
    key: { facilityId: string; medicationId: string; batchNumber: string },
    data: { expiryDate: Date; quantity: number; unitCostMinor?: number },
    db: DbClient = prisma,
  ) =>
    db.medicationInventory.upsert({
      where: { facilityId_medicationId_batchNumber: key },
      create: { ...key, ...data },
      update: { quantity: { increment: data.quantity }, expiryDate: data.expiryDate, unitCostMinor: data.unitCostMinor },
      include: { medication: true },
    }),

  // Unexpired batches with stock, earliest expiry first (first-expiry-first-out), locked until the
  // transaction ends so two pharmacists can't dispense the same units at the same time.
  lockDispensableBatches: (facilityId: string, medicationId: string, db: DbClient) =>
    db.$queryRaw<{ id: string; quantity: number }[]>`
      SELECT "id", "quantity" FROM "medication_inventory"
      WHERE "facility_id" = ${facilityId}::uuid AND "medication_id" = ${medicationId}::uuid
        AND "quantity" > 0 AND "expiry_date" >= CURRENT_DATE
      ORDER BY "expiry_date" ASC, "created_at" ASC
      FOR UPDATE`,

  decrementStock: (id: string, by: number, db: DbClient) =>
    db.medicationInventory.update({ where: { id }, data: { quantity: { decrement: by } } }),

  findDispenses: (facilityId: string, db: DbClient = prisma) =>
    db.medicationDispense.findMany({
      where: { facilityId },
      include: { medication: true, patient: { select: patientSummarySelect }, dispensedBy: { select: staffNameSelect } },
      orderBy: { dispensedAt: "desc" },
      take: 50,
    }),

  createDispense: (data: Prisma.MedicationDispenseUncheckedCreateInput, db: DbClient = prisma) =>
    db.medicationDispense.create({
      data,
      include: { medication: true, patient: { select: patientSummarySelect }, dispensedBy: { select: staffNameSelect } },
    }),
};
