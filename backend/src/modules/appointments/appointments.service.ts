import { prisma } from "../../config/database.js";
import { AppointmentStatus } from "../../generated/prisma/client.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { appointmentsRepository } from "./appointments.repository.js";
import { CreateAppointmentInput, ListAppointmentsQuery, UpdateAppointmentStatusInput } from "./appointments.validation.js";

// Where a booking may go next. A cancelled or missed booking can be put back on the schedule;
// a checked-in one is final (it became a visit).
const NEXT_STATUS: Record<AppointmentStatus, AppointmentStatus[]> = {
  scheduled: ["checked_in", "cancelled", "no_show"],
  cancelled: ["scheduled"],
  no_show: ["scheduled"],
  checked_in: [],
};

export const appointmentsService = {
  getAppointments: (location: SessionLocation, query: ListAppointmentsQuery) =>
    appointmentsRepository.findForFacility(location.facility.id, query.startDate, query.endDate),

  getPatientAppointments: (patientId: string) => appointmentsRepository.findForPatient(patientId),

  create: (actor: AuthUser, location: SessionLocation, input: CreateAppointmentInput) =>
    prisma.$transaction(async (tx) => {
      if (input.patientId && !(await appointmentsRepository.patientExists(input.patientId, tx))) throw notFound("Patient");
      if (input.providerId && !(await appointmentsRepository.findActiveUser(input.providerId, tx))) {
        throw badRequest("INVALID_PROVIDER", "Clinician not found or inactive");
      }

      const appointment = await appointmentsRepository.create(
        {
          facilityId: location.facility.id,
          patientId: input.patientId,
          patientName: input.patientName,
          patientPhone: input.patientPhone,
          providerId: input.providerId,
          specialtyId: input.specialtyId,
          startTime: input.startTime,
          endTime: input.endTime,
          reason: input.reason,
          notes: input.notes,
          createdBy: actor.id,
        },
        tx,
      );
      await auditService.record(
        { action: "appointment.created", entityType: "appointment", entityId: appointment.id, patientId: input.patientId },
        tx,
      );
      return appointment;
    }),

  updateStatus: (location: SessionLocation, id: string, input: UpdateAppointmentStatusInput) =>
    prisma.$transaction(async (tx) => {
      const current = await appointmentsRepository.find(id, tx);
      if (!current || current.facilityId !== location.facility.id) throw notFound("Appointment");
      if (!NEXT_STATUS[current.status].includes(input.status)) {
        throw conflict("INVALID_STATUS_CHANGE", `A ${current.status.replace("_", " ")} appointment can't become ${input.status.replace("_", " ")}`);
      }
      if (input.visitId) {
        if (input.status !== "checked_in") throw badRequest("UNEXPECTED_VISIT", "A visit is only linked when checking in");
        const visit = await appointmentsRepository.findVisit(input.visitId, tx);
        if (!visit || visit.facilityId !== current.facilityId || (current.patientId && visit.patientId !== current.patientId)) {
          throw badRequest("INVALID_VISIT", "The visit is for a different patient or facility");
        }
      }

      const appointment = await appointmentsRepository.update(
        id,
        { status: input.status, ...(input.visitId ? { visitId: input.visitId } : {}) },
        tx,
      );
      await auditService.record(
        {
          action: `appointment.${input.status}`,
          entityType: "appointment",
          entityId: id,
          patientId: appointment.patientId,
          before: { status: current.status },
          after: { status: appointment.status, visitId: appointment.visitId },
        },
        tx,
      );
      return appointment;
    }),
};
