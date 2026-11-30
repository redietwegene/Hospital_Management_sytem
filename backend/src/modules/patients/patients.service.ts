import { prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { birthDateFromAge, digitsOnly } from "../../utils/age.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { buildPageMeta, toSkipTake } from "../../utils/pagination.js";
import { nextFormattedNumber } from "../../utils/sequences.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { SessionLocation } from "../settings/settings.types.js";
import { patientsRepository } from "./patients.repository.js";
import { toPatientDetail, toPatientSummary } from "./patients.types.js";
import { DbClient } from "../../config/database.js";
import { Sex } from "../../generated/prisma/client.js";
import { CreatePatientInput, DuplicatesQuery, SearchPatientsQuery, UpdatePatientInput } from "./patients.validation.js";

export interface EmergencyPatientInput {
  givenName?: string;
  familyName?: string;
  phone?: string;
  sex: Sex;
  estimatedAgeYears?: number;
}

const PLACEHOLDER_FAMILY: Record<Sex, string> = { female: "Female", male: "Male", other: "Patient", unknown: "Patient" };

const phoneTail = (phone: string) => {
  const digits = digitsOnly(phone);
  return digits.length >= 7 ? digits.slice(-9) : "";
};

// Birth date and "estimated" flag from either an exact date or an estimated age.
const resolveBirthDate = (input: { birthDate?: string | null; estimatedAge?: { years: number; months: number } | null }) => {
  if (input.estimatedAge) {
    return { birthDate: birthDateFromAge(input.estimatedAge.years, input.estimatedAge.months), birthDateEstimated: true };
  }
  if (input.birthDate !== undefined) {
    return { birthDate: input.birthDate ? new Date(input.birthDate) : null, birthDateEstimated: false };
  }
  return {};
};

// Checks identifier types exist, values match their pattern, and unique values aren't used by another patient.
const validateIdentifiers = async (identifiers: { typeId: string; value: string }[], patientId: string | null) => {
  if (identifiers.length === 0) return;
  const typeIds = [...new Set(identifiers.map((i) => i.typeId))];
  if (typeIds.length !== identifiers.length) {
    throw badRequest("DUPLICATE_IDENTIFIER_TYPE", "Each identifier type can be entered only once");
  }
  const types = new Map((await patientsRepository.findIdentifierTypes(typeIds)).map((t) => [t.id, t]));
  for (const identifier of identifiers) {
    const type = types.get(identifier.typeId);
    if (!type || !type.isActive) throw badRequest("INVALID_IDENTIFIER_TYPE", "Unknown identifier type");
    if (type.pattern && !new RegExp(`^(?:${type.pattern})$`).test(identifier.value)) {
      throw badRequest("INVALID_IDENTIFIER", `${type.name} has an invalid format`, [
        { field: "identifiers", code: "INVALID_FORMAT", message: `${type.name} has an invalid format` },
      ]);
    }
  }
  const clashes = await patientsRepository.findIdentifierConflicts(identifiers, patientId);
  if (clashes.length > 0) {
    const clash = clashes[0];
    throw conflict("IDENTIFIER_IN_USE", `${clash.type.name} ${clash.value} already belongs to patient ${clash.patient.mrn}`);
  }
};

export const patientsService = {
  // Search by MRN, phone, identifier or name (every word must match part of the name).
  search: async (query: SearchPatientsQuery) => {
    const { skip, take } = toSkipTake(query);
    const q = query.q?.trim() ?? "";
    let where: Prisma.PatientWhereInput = { isActive: true };

    if (q) {
      const digits = digitsOnly(q);
      const words = q.split(/\s+/).filter(Boolean);
      where = {
        isActive: true,
        OR: [
          { mrn: { equals: q, mode: "insensitive" } },
          ...(digits.length >= 4 ? [{ phoneDigits: { contains: digits } }] : []),
          { identifiers: { some: { value: { equals: q, mode: "insensitive" } } } },
          {
            AND: words.map((word) => ({
              OR: [
                { givenName: { contains: word, mode: "insensitive" as const } },
                { middleName: { contains: word, mode: "insensitive" as const } },
                { familyName: { contains: word, mode: "insensitive" as const } },
              ],
            })),
          },
        ],
      };
    }

    const [items, total] = await patientsRepository.search(where, skip, take);
    return { items: items.map(toPatientSummary), meta: buildPageMeta(query, total) };
  },

  // Possible existing records for the person being registered, best match first.
  findDuplicates: async (query: DuplicatesQuery) => {
    const tail = phoneTail(query.phone);
    if (!tail && (query.givenName.length < 2 || query.familyName.length < 2)) return [];

    const rows = await patientsRepository.findDuplicateCandidates(query.givenName, query.familyName, tail, query.excludeId ?? null);
    const scored = rows
      .map((row) => {
        const nameScore = (row.given_score + row.family_score) / 2;
        const reasons = [...(row.phone_match ? ["Same phone number"] : []), ...(nameScore >= 0.5 ? ["Similar name"] : [])];
        return { id: row.id, score: nameScore + (row.phone_match ? 1 : 0), reasons };
      })
      .filter((c) => c.reasons.length > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const patients = new Map((await patientsRepository.findSummaries(scored.map((c) => c.id))).map((p) => [p.id, p]));
    return scored.flatMap((c) => {
      const patient = patients.get(c.id);
      return patient ? [{ patient: toPatientSummary(patient), reasons: c.reasons }] : [];
    });
  },

  get: async (id: string) => {
    const patient = await patientsRepository.findDetail(id);
    if (!patient) throw notFound("Patient");
    return toPatientDetail(patient);
  },

  // Opening a patient record is itself audited.
  view: async (id: string) => {
    const patient = await patientsService.get(id);
    await auditService.record({ action: "patient.viewed", entityType: "patient", entityId: id, patientId: id });
    return patient;
  },

  listVisits: async (patientId: string) => {
    await patientsService.get(patientId);
    return patientsRepository.findVisits(patientId, 20);
  },

  listIdentifierTypes: () => patientsRepository.listIdentifierTypes(),

  create: async (actor: AuthUser, location: SessionLocation | undefined, input: CreatePatientInput) => {
    await validateIdentifiers(input.identifiers, null);
    const { identifiers, contacts, estimatedAge: _estimatedAge, birthDate: _birthDate, ...profile } = input;

    return prisma.$transaction(async (tx) => {
      const mrn = await nextFormattedNumber(tx, "mrn");
      const patient = toPatientDetail(
        await patientsRepository.create(
          {
            ...profile,
            ...resolveBirthDate(input),
            mrn,
            phoneDigits: digitsOnly(input.phone),
            registeredFacilityId: location?.facility.id ?? null,
            createdBy: actor.id,
            updatedBy: actor.id,
            identifiers: { create: identifiers },
            contacts: { create: contacts },
          } as Prisma.PatientUncheckedCreateInput,
          tx,
        ),
      );
      await auditService.record(
        { action: "patient.created", entityType: "patient", entityId: patient.id, patientId: patient.id, after: patient },
        tx,
      );
      return patient;
    });
  },

  // Emergency registration with whatever is known. Without a full name the record is "unknown"
  // (e.g. "Unknown Male") until reception completes it. Runs inside the admission transaction.
  createEmergency: async (actor: AuthUser, location: SessionLocation, input: EmergencyPatientInput, tx: DbClient) => {
    const known = !!(input.givenName?.trim() && input.familyName?.trim());
    const phone = input.phone?.trim() ?? "";
    const mrn = await nextFormattedNumber(tx, "mrn");
    const patient = toPatientDetail(
      await patientsRepository.create(
        {
          mrn,
          givenName: input.givenName?.trim() || "Unknown",
          familyName: input.familyName?.trim() || PLACEHOLDER_FAMILY[input.sex],
          sex: input.sex,
          ...(input.estimatedAgeYears !== undefined ? resolveBirthDate({ estimatedAge: { years: input.estimatedAgeYears, months: 0 } }) : {}),
          phone,
          phoneDigits: digitsOnly(phone),
          isUnknown: !known,
          registeredFacilityId: location.facility.id,
          createdBy: actor.id,
          updatedBy: actor.id,
        },
        tx,
      ),
    );
    await auditService.record(
      { action: "patient.created", entityType: "patient", entityId: patient.id, patientId: patient.id, after: patient, metadata: { emergency: true } },
      tx,
    );
    return patient;
  },

  update: async (actor: AuthUser, id: string, input: UpdatePatientInput) => {
    const before = await patientsService.get(id);
    if (input.identifiers) await validateIdentifiers(input.identifiers, id);
    const { identifiers, contacts, estimatedAge: _estimatedAge, birthDate: _birthDate, ...profile } = input;

    return prisma.$transaction(async (tx) => {
      const patient = toPatientDetail(
        await patientsRepository.update(
          id,
          {
            ...profile,
            ...resolveBirthDate(input),
            ...(input.phone ? { phoneDigits: digitsOnly(input.phone) } : {}),
            ...(before.isUnknown && input.givenName && input.familyName ? { isUnknown: false } : {}),
            updatedBy: actor.id,
          },
          identifiers,
          contacts,
          tx,
        ),
      );
      await auditService.record(
        { action: "patient.updated", entityType: "patient", entityId: id, patientId: id, before, after: patient },
        tx,
      );
      return patient;
    });
  },
};
