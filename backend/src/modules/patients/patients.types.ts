import { Prisma } from "../../generated/prisma/client.js";
import { ageInYears } from "../../utils/age.js";

// Fields shown wherever a patient appears in a list (search results, queues).
export const patientSummarySelect = {
  id: true,
  mrn: true,
  givenName: true,
  middleName: true,
  familyName: true,
  sex: true,
  birthDate: true,
  birthDateEstimated: true,
  phone: true,
  isUnknown: true,
} satisfies Prisma.PatientSelect;

type SummaryRow = Prisma.PatientGetPayload<{ select: typeof patientSummarySelect }>;

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const toPatientSummary = (p: SummaryRow) => ({
  ...p,
  birthDate: isoDate(p.birthDate),
  ageYears: ageInYears(p.birthDate),
});

export type PatientSummary = ReturnType<typeof toPatientSummary>;

export const patientDetailInclude = {
  identifiers: { include: { type: { select: { id: true, code: true, name: true } } }, orderBy: { type: { sortOrder: "asc" } } },
  contacts: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.PatientInclude;

type DetailRow = Prisma.PatientGetPayload<{ include: typeof patientDetailInclude }>;

export const toPatientDetail = ({ phoneDigits: _digits, identifiers, contacts, ...p }: DetailRow) => ({
  ...p,
  birthDate: isoDate(p.birthDate),
  ageYears: ageInYears(p.birthDate),
  identifiers: identifiers.map((i) => ({ id: i.id, typeId: i.typeId, type: i.type, value: i.value })),
  contacts: contacts.map((c) => ({ id: c.id, name: c.name, relationship: c.relationship, phone: c.phone })),
});

export type PatientDetail = ReturnType<typeof toPatientDetail>;
