import { DbClient, prisma } from "../../config/database.js";
import { OrderCategory, OrderItemStatus, Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { OPEN_QUEUE_STATUSES } from "../registration/registration.types.js";
import { orderItemSelect } from "../clinical/clinical.repository.js";

export const worklistItemSelect = {
  ...orderItemSelect,
  patientId: true,
  order: { select: { id: true, priority: true, clinicalNote: true, orderedById: true, locationId: true, createdAt: true } },
} satisfies Prisma.OrderItemSelect;

export type WorklistItemRow = Prisma.OrderItemGetPayload<{ select: typeof worklistItemSelect }>;

export const diagnosticsRepository = {
  worklist: (locationIds: string[], category: OrderCategory, statuses: OrderItemStatus[], since?: Date) =>
    prisma.orderItem.findMany({
      where: {
        performLocationId: { in: locationIds },
        category,
        status: { in: statuses },
        ...(since ? { OR: [{ verifiedAt: { gte: since } }, { createdAt: { gte: since } }] } : {}),
      },
      select: worklistItemSelect,
      orderBy: { createdAt: "asc" },
      take: 300,
    }),

  patients: (ids: string[]) =>
    prisma.patient.findMany({ where: { id: { in: ids } }, select: patientSummarySelect }),

  visits: (ids: string[]) =>
    prisma.visit.findMany({ where: { id: { in: ids } }, select: { id: true, type: true, status: true, triageCategory: true } }),

  findItem: (id: string, db: DbClient = prisma) => db.orderItem.findUnique({ where: { id }, select: worklistItemSelect }),

  // Moves an item only if it is still in one of the expected states.
  transitionItem: async (id: string, from: OrderItemStatus[], data: Prisma.OrderItemUncheckedUpdateInput, db: DbClient) =>
    (await db.orderItem.updateMany({ where: { id, status: { in: from } }, data })).count === 1,

  itemsOfEntry: (queueEntryId: string, db: DbClient) =>
    db.orderItem.findMany({ where: { queueEntryId }, select: { status: true } }),

  findOpenEntry: (id: string, db: DbClient) =>
    db.queueEntry.findFirst({ where: { id, status: { in: OPEN_QUEUE_STATUSES } } }),

  closeEntry: (id: string, data: Prisma.QueueEntryUncheckedUpdateInput, db: DbClient) =>
    db.queueEntry.updateMany({ where: { id, status: { in: OPEN_QUEUE_STATUSES } }, data }),

  cancelUnpaidCharge: (orderItemId: string, actorId: string, db: DbClient) =>
    db.charge.updateMany({
      where: { orderItemId, status: "unpaid" },
      data: { status: "cancelled", queueEntryId: null, settledAt: new Date(), settledBy: actorId },
    }),

  findOrder: (id: string, db: DbClient) =>
    db.clinicalOrder.findUnique({
      where: { id },
      include: {
        items: { select: { status: true, performLocationId: true } },
        visit: { select: { id: true, status: true, patientId: true, facilityId: true, triageCategory: true } },
      },
    }),

  findPatientContact: (id: string, db: DbClient) =>
    db.patient.findUnique({ where: { id }, select: { givenName: true, phone: true, isUnknown: true } }),

  markReturned: async (id: string, db: DbClient) =>
    (await db.clinicalOrder.updateMany({ where: { id, returnedAt: null }, data: { returnedAt: new Date() } })).count === 1,

  findLocation: (id: string, db: DbClient) =>
    db.location.findUnique({ where: { id }, select: { id: true, name: true, services: true, isActive: true } }),

  openEntryAt: (visitId: string, locationId: string, db: DbClient) =>
    db.queueEntry.findFirst({ where: { visitId, locationId, status: { in: OPEN_QUEUE_STATUSES } } }),

  setEntryNote: (id: string, note: string, db: DbClient) => db.queueEntry.update({ where: { id }, data: { note } }),
};
