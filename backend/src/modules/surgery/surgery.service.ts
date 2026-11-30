import { prisma } from "../../config/database.js";
import { PermissionKey } from "../../config/permissions.js";
import { Prisma, SurgeryStatus } from "../../generated/prisma/client.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { surgeryRepository } from "./surgery.repository.js";
import { CreateTheatreInput, ScheduleSurgeryInput, UpdateSurgeryStatusInput } from "./surgery.validation.js";

// Where an operation may go next. Completed and cancelled operations are final; staying in the
// same step is allowed so notes can be added along the way.
const NEXT_STATUS: Record<SurgeryStatus, SurgeryStatus[]> = {
  scheduled: ["in_progress", "cancelled"],
  in_progress: ["in_progress", "recovery", "completed", "cancelled"],
  recovery: ["recovery", "completed"],
  completed: [],
  cancelled: [],
};

const needs = (actor: AuthUser, key: PermissionKey) => {
  if (!actor.permissions.includes(key)) throw forbidden();
};

export const surgeryService = {
  getTheatres: (location: SessionLocation) => surgeryRepository.findTheatres(location.facility.id),

  createTheatre: (location: SessionLocation, input: CreateTheatreInput) =>
    prisma.$transaction(async (tx) => {
      const theatre = await surgeryRepository.createTheatre({ name: input.name, facilityId: location.facility.id }, tx);
      await auditService.record({ action: "surgery.theatre.created", entityType: "operating_theatre", entityId: theatre.id, after: theatre }, tx);
      return theatre;
    }),

  getSurgeries: (location: SessionLocation) => surgeryRepository.findSurgeriesByFacility(location.facility.id),

  scheduleSurgery: (location: SessionLocation, input: ScheduleSurgeryInput) =>
    prisma.$transaction(async (tx) => {
      const visit = await surgeryRepository.findVisit(input.visitId, tx);
      if (!visit || visit.facilityId !== location.facility.id) throw notFound("Visit");
      if (visit.status !== "active") throw conflict("VISIT_NOT_ACTIVE", "This visit has ended");

      const theatre = await surgeryRepository.findTheatre(input.theatreId, tx);
      if (!theatre?.isActive || theatre.facilityId !== location.facility.id) {
        throw badRequest("INVALID_THEATRE", "Theatre not found in this facility");
      }
      for (const [field, id] of [
        ["primarySurgeonId", input.primarySurgeonId],
        ["anesthesiologistId", input.anesthesiologistId],
      ] as const) {
        if (id && !(await surgeryRepository.findActiveUser(id, tx))) {
          throw badRequest("INVALID_STAFF", "Staff member not found or inactive", [{ field, code: "INVALID_STAFF" }]);
        }
      }

      const surgery = await surgeryRepository.createSurgery(
        {
          visitId: visit.id,
          patientId: visit.patientId,
          theatreId: theatre.id,
          primarySurgeonId: input.primarySurgeonId,
          anesthesiologistId: input.anesthesiologistId,
          scheduledTime: input.scheduledTime,
          preOpDiagnosis: input.preOpDiagnosis,
          operationPerformed: input.operationPerformed,
        },
        tx,
      );
      await auditService.record(
        { action: "surgery.scheduled", entityType: "surgery_record", entityId: surgery.id, patientId: visit.patientId },
        tx,
      );
      return surgery;
    }),

  updateStatus: (actor: AuthUser, location: SessionLocation, id: string, input: UpdateSurgeryStatusInput) =>
    prisma.$transaction(async (tx) => {
      const current = await surgeryRepository.findSurgery(id, tx);
      if (!current || current.theatre.facilityId !== location.facility.id) throw notFound("Operation");
      if (!NEXT_STATUS[current.status].includes(input.status)) {
        throw conflict("INVALID_STATUS_CHANGE", `An operation that is ${current.status.replace("_", " ")} can't become ${input.status.replace("_", " ")}`);
      }

      // Cancelling is a scheduling decision; the operation notes and anesthesia record each need
      // their own privilege.
      if (input.status === "cancelled") needs(actor, "surgery.schedule");
      if (input.postOpDiagnosis !== undefined || input.surgeonNotes !== undefined) needs(actor, "surgery.notes.write");
      if (input.anesthesiaNotes !== undefined) needs(actor, "surgery.anesthesia.write");

      const data: Prisma.SurgeryRecordUncheckedUpdateInput = { status: input.status };
      if (input.status === "in_progress" && !current.startTime) data.startTime = new Date();
      if ((input.status === "recovery" || input.status === "completed") && !current.endTime) data.endTime = new Date();
      if (input.postOpDiagnosis !== undefined) data.postOpDiagnosis = input.postOpDiagnosis;
      if (input.surgeonNotes !== undefined) data.surgeonNotes = input.surgeonNotes;
      if (input.anesthesiaNotes !== undefined) data.anesthesiaNotes = input.anesthesiaNotes;

      const surgery = await surgeryRepository.updateSurgery(id, data, tx);
      await auditService.record(
        {
          action: `surgery.${input.status}`,
          entityType: "surgery_record",
          entityId: surgery.id,
          patientId: surgery.patientId,
          before: { status: current.status },
          after: { status: surgery.status },
        },
        tx,
      );
      return surgery;
    }),
};
