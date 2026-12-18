import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { patientDetailInclude, patientSummarySelect } from "./patients.types.js";

export interface DuplicateCandidateRow {
  id: string;
  given_score: number;
  family_score: number;
  phone_match: boolean;
}

export const patientsRepository = {
  search: (where: Prisma.PatientWhereInput, skip: number, take: number) =>
    prisma.$transaction([
      prisma.patient.findMany({
        where,
        select: patientSummarySelect,
        orderBy: [{ updatedAt: "desc" }],
        skip,
        take,
      }),
      prisma.patient.count({ where }),
    ]),

  findSummaries: (ids: string[]) =>
    prisma.patient.findMany({ where: { id: { in: ids } }, select: patientSummarySelect }),

  findDetail: (id: string, db: DbClient = prisma) =>
    db.patient.findUnique({ where: { id }, include: patientDetailInclude }),

  // Candidates with the same phone (last 9 digits, ignores country code formats) or a similar
  // given AND family name (trigram similarity, tolerant to spelling differences).
  findDuplicateCandidates: (givenName: string, familyName: string, phoneTail: string, excludeId: string | null) =>
    prisma.$queryRaw<DuplicateCandidateRow[]>`
      SELECT "id",
             similarity("given_name", ${givenName})::float  AS given_score,
             similarity("family_name", ${familyName})::float AS family_score,
             (${phoneTail} <> '' AND right("phone_digits", 9) = ${phoneTail}) AS phone_match
      FROM "patients"
      WHERE "is_active"
        AND (${excludeId}::uuid IS NULL OR "id" <> ${excludeId}::uuid)
        AND (
          (${phoneTail} <> '' AND right("phone_digits", 9) = ${phoneTail})
          OR (${givenName} <> '' AND ${familyName} <> '' AND "given_name" % ${givenName} AND "family_name" % ${familyName})
        )
      LIMIT 20`,

  findIdentifierTypes: (ids: string[]) =>
    prisma.patientIdentifierType.findMany({ where: { id: { in: ids } } }),

  listIdentifierTypes: () =>
    prisma.patientIdentifierType.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),

  // Patients (other than `excludeId`) already holding one of these identifier values.
  findIdentifierConflicts: (pairs: { typeId: string; value: string }[], excludeId: string | null) =>
    pairs.length === 0
      ? Promise.resolve([])
      : prisma.patientIdentifier.findMany({
          where: {
            OR: pairs.map((p) => ({ typeId: p.typeId, value: { equals: p.value, mode: "insensitive" as const } })),
            patientId: excludeId ? { not: excludeId } : undefined,
            type: { isUnique: true },
          },
          include: { type: { select: { name: true } }, patient: { select: { mrn: true } } },
        }),

  create: (data: Prisma.PatientUncheckedCreateInput, db: DbClient) =>
    db.patient.create({ data, include: patientDetailInclude }),

  update: async (
    id: string,
    data: Prisma.PatientUncheckedUpdateInput,
    identifiers: { typeId: string; value: string }[] | undefined,
    contacts: { name: string; relationship?: string | null; phone?: string | null }[] | undefined,
    db: DbClient,
  ) => {
    if (identifiers) {
      await db.patientIdentifier.deleteMany({ where: { patientId: id } });
      await db.patientIdentifier.createMany({ data: identifiers.map((i) => ({ ...i, patientId: id })) });
    }
    if (contacts) {
      await db.patientContact.deleteMany({ where: { patientId: id } });
      await db.patientContact.createMany({ data: contacts.map((c) => ({ ...c, patientId: id })) });
    }
    return db.patient.update({ where: { id }, data, include: patientDetailInclude });
  },

  findVisits: (patientId: string, take: number) =>
    prisma.visit.findMany({
      where: { patientId },
      orderBy: { startedAt: "desc" },
      take,
      include: {
        checkInLocation: { select: { id: true, name: true } },
        queueEntries: {
          orderBy: { enteredAt: "asc" },
          select: { id: true, service: true, status: true, awaitingPayment: true, enteredAt: true, completedAt: true, location: { select: { id: true, name: true } } },
        },
      },
    }),
};
