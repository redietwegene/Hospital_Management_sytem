import { DbClient, prisma } from "../../config/database.js";
import { LocationService, OrderCategory, Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";
import { OPEN_QUEUE_STATUSES } from "../registration/registration.types.js";

export const testSelect = {
  id: true,
  code: true,
  name: true,
  category: true,
  specimen: true,
  modality: true,
  parameters: true,
  isActive: true,
  billableService: { select: { id: true, priceMinor: true, isActive: true } },
} satisfies Prisma.OrderableTestSelect;

export const orderItemSelect = {
  id: true,
  orderId: true,
  visitId: true,
  category: true,
  status: true,
  performLocationId: true,
  queueEntryId: true,
  results: true,
  flags: true,
  resultComment: true,
  findings: true,
  impression: true,
  collectedAt: true,
  resultedAt: true,
  resultedBy: true,
  verifiedAt: true,
  verifiedBy: true,
  cancelReason: true,
  createdAt: true,
  test: { select: { id: true, code: true, name: true, category: true, specimen: true, modality: true, parameters: true } },
  charge: { select: { id: true, status: true, amountMinor: true, currency: true, queueEntryId: true } },
} satisfies Prisma.OrderItemSelect;

export type OrderItemRow = Prisma.OrderItemGetPayload<{ select: typeof orderItemSelect }>;

export const clinicalRepository = {
  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({
      where: { id },
      include: { patient: { select: patientSummarySelect } },
    }),

  // ─── Notes ───

  listNotes: (visitId: string) => prisma.clinicalNote.findMany({ where: { visitId }, orderBy: { createdAt: "asc" } }),

  findNote: (visitId: string, authorId: string) =>
    prisma.clinicalNote.findUnique({ where: { visitId_authorId: { visitId, authorId } } }),

  upsertNote: (
    key: { visitId: string; authorId: string },
    create: Prisma.ClinicalNoteUncheckedCreateInput,
    update: Prisma.ClinicalNoteUncheckedUpdateInput,
    db: DbClient,
  ) => db.clinicalNote.upsert({ where: { visitId_authorId: key }, create, update }),

  // ─── Diagnoses ───

  listDiagnoses: (visitId: string) =>
    prisma.diagnosis.findMany({ where: { visitId, removedAt: null }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),

  findDiagnosis: (id: string) => prisma.diagnosis.findUnique({ where: { id } }),

  findCode: (code: string) => prisma.diagnosisCode.findUnique({ where: { code } }),

  createDiagnosis: (data: Prisma.DiagnosisUncheckedCreateInput, db: DbClient) => db.diagnosis.create({ data }),

  updateDiagnosis: (id: string, data: Prisma.DiagnosisUncheckedUpdateInput, db: DbClient) =>
    db.diagnosis.update({ where: { id }, data }),

  clearPrimary: (visitId: string, db: DbClient) =>
    db.diagnosis.updateMany({ where: { visitId, isPrimary: true }, data: { isPrimary: false } }),

  // Codes starting with the text first (e.g. "B54"), then titles containing it or spelled similarly.
  searchCodes: (q: string) =>
    prisma.$queryRaw<{ code: string; title: string; system: string }[]>`
      SELECT "code", "title", "system"
      FROM "diagnosis_codes"
      WHERE "is_active"
        AND (left(upper("code"), length(${q})) = upper(${q})
             OR strpos(lower("title"), lower(${q})) > 0
             OR "title" % ${q})
      ORDER BY (left(upper("code"), length(${q})) = upper(${q})) DESC,
               (strpos(lower("title"), lower(${q})) > 0) DESC,
               similarity("title", ${q}) DESC,
               "code"
      LIMIT 25`,

  importCodes: (system: string, codes: string[], titles: string[]) =>
    prisma.$executeRaw`
      INSERT INTO "diagnosis_codes" ("code", "title", "system", "is_active")
      SELECT c, t, ${system}, true FROM unnest(${codes}::text[], ${titles}::text[]) AS x(c, t)
      ON CONFLICT ("code") DO UPDATE SET "title" = EXCLUDED."title", "system" = EXCLUDED."system", "is_active" = true`,

  // Earlier visits of the patient with their diagnoses, newest first.
  patientHistory: (patientId: string, excludeVisitId: string) =>
    prisma.visit.findMany({
      where: { patientId, id: { not: excludeVisitId } },
      orderBy: { startedAt: "desc" },
      take: 10,
      select: {
        id: true,
        type: true,
        status: true,
        startedAt: true,
        diagnoses: {
          where: { removedAt: null },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: { id: true, code: true, title: true, certainty: true, isPrimary: true },
        },
      },
    }),

  latestTriage: (visitId: string) =>
    prisma.triageAssessment.findFirst({ where: { visitId }, orderBy: { assessedAt: "desc" }, include: { vitalSigns: true } }),

  userNames: (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([])
      : prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, givenName: true, familyName: true } }),

  // ─── Test catalog ───

  listTests: (facilityId: string, category: OrderCategory | undefined, includeInactive: boolean) =>
    prisma.orderableTest.findMany({
      where: { facilityId, ...(category ? { category } : {}), ...(includeInactive ? {} : { isActive: true }) },
      select: testSelect,
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),

  findTest: (id: string, db: DbClient = prisma) =>
    db.orderableTest.findUnique({ where: { id }, select: { ...testSelect, facilityId: true } }),

  findTests: (ids: string[], db: DbClient = prisma) =>
    db.orderableTest.findMany({ where: { id: { in: ids } }, select: { ...testSelect, facilityId: true } }),

  existsTestCode: (facilityId: string, code: string) =>
    prisma.orderableTest.count({ where: { facilityId, code } }).then((n) => n > 0),

  createTest: (data: Prisma.OrderableTestUncheckedCreateInput, db: DbClient) =>
    db.orderableTest.create({ data, select: testSelect }),

  updateTest: (id: string, data: Prisma.OrderableTestUncheckedUpdateInput, db: DbClient) =>
    db.orderableTest.update({ where: { id }, data, select: testSelect }),

  // Locations where tests of a kind are done.
  performLocations: (facilityId: string, services: LocationService[]) =>
    prisma.location.findMany({
      where: { facilityId, isActive: true, services: { hasSome: services } },
      select: { id: true, name: true, services: true },
      orderBy: { name: "asc" },
    }),

  // ─── Orders ───

  createOrder: (data: Prisma.ClinicalOrderUncheckedCreateInput, db: DbClient) => db.clinicalOrder.create({ data }),

  createItem: (data: Prisma.OrderItemUncheckedCreateInput, db: DbClient) => db.orderItem.create({ data }),

  listOrders: (visitId: string) =>
    prisma.clinicalOrder.findMany({
      where: { visitId },
      orderBy: { createdAt: "desc" },
      include: { items: { select: orderItemSelect, orderBy: { createdAt: "asc" } } },
    }),

  // An open queue step of this visit at a place, to add more tests to instead of queueing twice.
  findOpenEntry: (visitId: string, locationId: string, service: LocationService, db: DbClient) =>
    db.queueEntry.findFirst({ where: { visitId, locationId, service, status: { in: OPEN_QUEUE_STATUSES } } }),

  updateEntryNote: (id: string, note: string, db: DbClient) => db.queueEntry.update({ where: { id }, data: { note } }),

  getSetting: (key: string) => prisma.setting.findUnique({ where: { key } }),

  putSetting: (key: string, value: Prisma.InputJsonValue, updatedBy: string, db: DbClient) =>
    db.setting.upsert({ where: { key }, create: { key, value, updatedBy }, update: { value, updatedBy } }),
};
