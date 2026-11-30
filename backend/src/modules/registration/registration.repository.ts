import { DbClient, prisma } from "../../config/database.js";
import { LocationService, Prisma, QueueStatus } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { OPEN_QUEUE_STATUSES } from "./registration.types.js";

export const queueEntrySelect = {
  id: true,
  visitId: true,
  locationId: true,
  service: true,
  priority: true,
  status: true,
  awaitingPayment: true,
  note: true,
  fromLocationId: true,
  enteredAt: true,
  calledAt: true,
  startedAt: true,
  completedAt: true,
  specialty: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, title: true, givenName: true, familyName: true } },
  patient: { select: patientSummarySelect },
  visit: { select: { id: true, type: true, status: true, triageCategory: true, startedAt: true } },
} satisfies Prisma.QueueEntrySelect;

export type QueueEntryRow = Prisma.QueueEntryGetPayload<{ select: typeof queueEntrySelect }>;

export const registrationRepository = {
  findActiveVisit: (patientId: string, db: DbClient = prisma) =>
    db.visit.findFirst({ where: { patientId, status: "active" }, select: { id: true, startedAt: true } }),

  findVisit: (id: string, db: DbClient = prisma) => db.visit.findUnique({ where: { id } }),

  findVisitDetail: (id: string) =>
    prisma.visit.findUnique({
      where: { id },
      include: {
        patient: { select: patientSummarySelect },
        checkInLocation: { select: { id: true, name: true } },
        queueEntries: {
          orderBy: { enteredAt: "asc" },
          select: {
            id: true,
            service: true,
            status: true,
            priority: true,
            note: true,
            cancelReason: true,
            enteredAt: true,
            calledAt: true,
            startedAt: true,
            completedAt: true,
            location: { select: { id: true, name: true } },
            specialty: { select: { id: true, name: true } },
            assignedTo: { select: { id: true, title: true, givenName: true, familyName: true } },
          },
        },
        triageAssessments: { orderBy: { assessedAt: "desc" }, include: { vitalSigns: true } },
      },
    }),

  createVisit: (data: Prisma.VisitUncheckedCreateInput, db: DbClient) => db.visit.create({ data }),

  updateVisit: (id: string, data: Prisma.VisitUncheckedUpdateInput, db: DbClient) => db.visit.update({ where: { id }, data }),

  createEntry: (data: Prisma.QueueEntryUncheckedCreateInput, db: DbClient) =>
    db.queueEntry.create({ data, select: queueEntrySelect }),

  findEntry: (id: string, db: DbClient = prisma) => db.queueEntry.findUnique({ where: { id }, select: queueEntrySelect }),

  // Moves an entry only if it is still in one of the expected states; returns false if someone
  // else changed it first (e.g. two nurses calling the same patient).
  transitionEntry: async (id: string, from: QueueStatus[], data: Prisma.QueueEntryUncheckedUpdateInput, db: DbClient) => {
    const result = await db.queueEntry.updateMany({ where: { id, status: { in: from } }, data });
    return result.count === 1;
  },

  setAwaitingPayment: (ids: string[], awaitingPayment: boolean, db: DbClient) =>
    db.queueEntry.updateMany({ where: { id: { in: ids } }, data: { awaitingPayment } }),

  // Stops holding every step of a visit for payment (e.g. patient switched to insurance).
  releaseVisitHolds: (visitId: string, db: DbClient) =>
    db.queueEntry.updateMany({ where: { visitId, awaitingPayment: true }, data: { awaitingPayment: false } }),

  cancelOpenEntries: (visitId: string, reason: string, db: DbClient) =>
    db.queueEntry.updateMany({
      where: { visitId, status: { in: OPEN_QUEUE_STATUSES } },
      data: { status: "cancelled", cancelReason: reason, completedAt: new Date() },
    }),

  setOpenEntriesPriority: (visitId: string, priority: Prisma.QueueEntryUncheckedUpdateInput["priority"], db: DbClient) =>
    db.queueEntry.updateMany({ where: { visitId, status: { in: ["waiting", "called"] } }, data: { priority } }),

  // Open entries at the user's room, plus patients still waiting in shared queues of the groups
  // that contain it (e.g. "OPD" above "OPD Room 1").
  listOpenEntries: (locationId: string, sharedLocationIds: string[], services: LocationService[]) =>
    prisma.queueEntry.findMany({
      where: {
        service: { in: services },
        OR: [
          { locationId, status: { in: OPEN_QUEUE_STATUSES } },
          ...(sharedLocationIds.length > 0 ? [{ locationId: { in: sharedLocationIds }, status: "waiting" as const }] : []),
        ],
      },
      select: queueEntrySelect,
    }),

  findLocationNames: (ids: string[]) =>
    prisma.location.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),

  // Every location of a facility (active or not) for tree lookups.
  listFacilityLocations: (facilityId: string) =>
    prisma.location.findMany({
      where: { facilityId },
      select: {
        id: true,
        code: true,
        name: true,
        parentId: true,
        services: true,
        isActive: true,
        specialtyId: true,
        specialty: { select: { id: true, name: true } },
      },
      orderBy: { name: "asc" },
    }),

  // Patients waiting (or called) per location and service.
  countWaiting: async (facilityId: string) => {
    const rows = await prisma.queueEntry.groupBy({
      by: ["locationId", "service"],
      where: { status: { in: ["waiting", "called"] }, location: { facilityId } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ locationId: r.locationId, service: r.service, count: r._count._all }));
  },

  listRoutes: (fromLocationId: string) =>
    prisma.locationRoute.findMany({ where: { fromLocationId, to: { isActive: true } }, orderBy: { sortOrder: "asc" } }),

  // Active clinicians (anyone with a profession) and where they may work.
  listClinicians: () =>
    prisma.user.findMany({
      where: { status: "active", profession: { not: null } },
      select: {
        id: true,
        title: true,
        givenName: true,
        familyName: true,
        profession: true,
        allLocations: true,
        specialty: { select: { id: true, name: true } },
        locations: { select: { locationId: true } },
      },
      orderBy: [{ familyName: "asc" }, { givenName: "asc" }],
    }),

  // Where people have been working recently: sign-ins whose token was used (rotated) since `since`.
  listRecentSessions: (since: Date) =>
    prisma.refreshToken.findMany({
      where: { revokedAt: null, createdAt: { gte: since }, locationId: { not: null } },
      select: { userId: true, locationId: true },
    }),

  findUserForAssignment: (id: string) =>
    prisma.user.findUnique({
      where: { id },
      select: { id: true, status: true, allLocations: true, locations: { select: { locationId: true } } },
    }),

  findSpecialty: (id: string) => prisma.specialty.findUnique({ where: { id } }),
};
