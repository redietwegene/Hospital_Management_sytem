import { DbClient, prisma } from "../../config/database.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { inpatientRepository } from "./inpatient.repository.js";
import {
  AddBedsInput,
  AdmitPatientInput,
  CreateWardInput,
  DischargePatientInput,
  TransferPatientInput,
  UpdateBedInput,
  UpdateBedStatusInput,
  UpdateWardInput,
} from "./inpatient.validation.js";

// Locks the bed and checks a patient can be put in it: in this facility, in use, and free.
const takeBed = async (bedId: string, facilityId: string, db: DbClient) => {
  const bed = await inpatientRepository.lockBed(bedId, db);
  if (!bed || !bed.is_active || bed.facility_id !== facilityId) throw notFound("Bed");
  if (bed.status !== "available") throw conflict("BED_NOT_AVAILABLE", `This bed is ${bed.status}`);
  await inpatientRepository.updateBedStatus(bed.id, "occupied", db);
  return bed;
};

// Admissions of another facility are treated as not found.
const findOpenAdmission = async (admissionId: string, location: SessionLocation, db: DbClient) => {
  const admission = await inpatientRepository.findAdmission(admissionId, db);
  if (!admission || admission.visit.facilityId !== location.facility.id) throw notFound("Admission");
  if (admission.dischargedAt) throw conflict("ALREADY_DISCHARGED", "This patient has already been discharged");
  return admission;
};

// A ward of the user's facility, or not found.
const findOwnWard = async (wardId: string, location: SessionLocation, db: DbClient) => {
  const ward = await inpatientRepository.findWard(wardId, db);
  if (!ward || ward.facilityId !== location.facility.id) throw notFound("Ward");
  return ward;
};

const checkWardName = async (location: SessionLocation, name: string, exceptId: string | null, db: DbClient) => {
  const same = await inpatientRepository.findWardByName(location.facility.id, name, db);
  if (same && same.id !== exceptId) throw conflict("WARD_NAME_TAKEN", `There is already a ward called ${same.name}`, [{ field: "name", code: "TAKEN" }]);
};

const checkBedCodesFree = async (wardId: string, codes: string[], db: DbClient) => {
  const taken = await inpatientRepository.findBedsByCode(wardId, codes, db);
  if (taken.length > 0) {
    throw conflict("BED_CODE_TAKEN", `Already in this ward: ${taken.map((b) => b.code).join(", ")}`, [{ field: "codes", code: "TAKEN" }]);
  }
};

export const inpatientService = {
  // ── Setup (wards and beds) ──
  getWardsForSetup: async (location: SessionLocation) =>
    (await inpatientRepository.findWardsForSetup(location.facility.id)).map((ward) => ({
      ...ward,
      beds: ward.beds.map(({ admissions, ...bed }) => ({ ...bed, occupied: admissions.length > 0 })),
    })),

  createWard: (location: SessionLocation, input: CreateWardInput) =>
    prisma.$transaction(async (tx) => {
      await checkWardName(location, input.name, null, tx);
      const ward = await inpatientRepository.createWard({ facilityId: location.facility.id, name: input.name, description: input.description ?? null }, tx);
      await auditService.record({ action: "inpatient.ward.created", entityType: "ward", entityId: ward.id, after: ward }, tx);
      return ward;
    }),

  updateWard: (location: SessionLocation, wardId: string, input: UpdateWardInput) =>
    prisma.$transaction(async (tx) => {
      const before = await findOwnWard(wardId, location, tx);
      if (input.name !== undefined) await checkWardName(location, input.name, wardId, tx);
      if (input.isActive === false && (await inpatientRepository.countOccupiedBeds(wardId, tx)) > 0) {
        throw conflict("WARD_IN_USE", "Patients are still admitted in this ward: transfer or discharge them first");
      }
      const ward = await inpatientRepository.updateWard(wardId, input, tx);
      await auditService.record({ action: "inpatient.ward.updated", entityType: "ward", entityId: wardId, before, after: ward }, tx);
      return ward;
    }),

  addBeds: (location: SessionLocation, wardId: string, input: AddBedsInput) =>
    prisma.$transaction(async (tx) => {
      await findOwnWard(wardId, location, tx);
      await checkBedCodesFree(wardId, input.codes, tx);
      const { count } = await inpatientRepository.createBeds(wardId, input.codes, tx);
      await auditService.record({ action: "inpatient.beds.added", entityType: "ward", entityId: wardId, metadata: { codes: input.codes } }, tx);
      return { added: count };
    }),

  updateBed: (location: SessionLocation, bedId: string, input: UpdateBedInput) =>
    prisma.$transaction(async (tx) => {
      const bed = await inpatientRepository.lockBed(bedId, tx);
      if (!bed || bed.facility_id !== location.facility.id) throw notFound("Bed");
      const current = (await inpatientRepository.findBed(bedId, tx))!;
      if (input.code !== undefined && input.code.toUpperCase() !== current.code.toUpperCase()) {
        await checkBedCodesFree(current.wardId, [input.code], tx);
      }
      if (input.isActive === false && (await inpatientRepository.hasCurrentAdmission(bedId, tx))) {
        throw conflict("BED_OCCUPIED", "A patient is in this bed: transfer or discharge them first");
      }
      const updated = await inpatientRepository.updateBed(bedId, input, tx);
      await auditService.record(
        { action: "inpatient.bed.updated", entityType: "bed", entityId: bedId, before: { code: current.code, isActive: current.isActive }, after: { code: updated.code, isActive: updated.isActive } },
        tx,
      );
      return updated;
    }),

  // ── Care ──
  getWards: (location: SessionLocation) => inpatientRepository.findWards(location.facility.id),

  admitPatient: (actor: AuthUser, location: SessionLocation, input: AdmitPatientInput) =>
    prisma.$transaction(async (tx) => {
      const visit = await inpatientRepository.findVisit(input.visitId, tx);
      if (!visit || visit.facilityId !== location.facility.id) throw notFound("Visit");
      if (visit.status !== "active") throw conflict("VISIT_NOT_ACTIVE", "This visit has ended");
      // One admission per visit (also enforced by a unique index).
      if (await inpatientRepository.findAdmissionByVisit(visit.id, tx)) {
        throw conflict("ALREADY_ADMITTED", "This visit already has an admission");
      }

      if (input.bedId) await takeBed(input.bedId, location.facility.id, tx);
      await inpatientRepository.setVisitInpatient(visit.id, tx);

      const admission = await inpatientRepository.createAdmission(
        { visitId: visit.id, patientId: visit.patientId, bedId: input.bedId, admittedBy: actor.id, notes: input.notes },
        tx,
      );
      await auditService.record(
        { action: "inpatient.admitted", entityType: "admission", entityId: admission.id, patientId: visit.patientId, after: admission },
        tx,
      );
      return admission;
    }),

  transferPatient: (location: SessionLocation, admissionId: string, input: TransferPatientInput) =>
    prisma.$transaction(async (tx) => {
      const admission = await findOpenAdmission(admissionId, location, tx);
      if (admission.bedId === input.bedId) throw badRequest("SAME_BED", "The patient is already in this bed");

      await takeBed(input.bedId, location.facility.id, tx);
      // The bed left behind needs cleaning before the next patient.
      if (admission.bedId) await inpatientRepository.updateBedStatus(admission.bedId, "cleaning", tx);

      const updated = await inpatientRepository.updateAdmission(
        admissionId,
        { bedId: input.bedId, ...(input.notes !== undefined ? { notes: input.notes } : {}) },
        tx,
      );
      await auditService.record(
        {
          action: "inpatient.transferred",
          entityType: "admission",
          entityId: admissionId,
          patientId: admission.patientId,
          before: { bedId: admission.bedId },
          after: { bedId: updated.bedId },
        },
        tx,
      );
      return updated;
    }),

  dischargePatient: (actor: AuthUser, location: SessionLocation, admissionId: string, input: DischargePatientInput) =>
    prisma.$transaction(async (tx) => {
      const admission = await findOpenAdmission(admissionId, location, tx);
      if (admission.bedId) await inpatientRepository.updateBedStatus(admission.bedId, "cleaning", tx);

      const updated = await inpatientRepository.updateAdmission(
        admissionId,
        { dischargedAt: new Date(), dischargedBy: actor.id, ...(input.notes !== undefined ? { notes: input.notes } : {}) },
        tx,
      );
      await auditService.record(
        { action: "inpatient.discharged", entityType: "admission", entityId: admissionId, patientId: admission.patientId },
        tx,
      );
      return updated;
    }),

  updateBedStatus: (location: SessionLocation, bedId: string, input: UpdateBedStatusInput) =>
    prisma.$transaction(async (tx) => {
      const bed = await inpatientRepository.lockBed(bedId, tx);
      if (!bed || bed.facility_id !== location.facility.id) throw notFound("Bed");
      if (await inpatientRepository.hasCurrentAdmission(bedId, tx)) {
        throw conflict("BED_OCCUPIED", "A patient is in this bed: transfer or discharge them first");
      }

      const updated = await inpatientRepository.updateBedStatus(bedId, input.status, tx);
      await auditService.record(
        { action: `inpatient.bed_marked_${input.status}`, entityType: "bed", entityId: bedId, before: { status: bed.status } },
        tx,
      );
      return updated;
    }),
};
