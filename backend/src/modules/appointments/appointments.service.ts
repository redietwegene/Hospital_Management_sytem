import { prisma } from "../../config/database.js";
import { AppointmentStatus } from "../../generated/prisma/client.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { appointmentsRepository } from "./appointments.repository.js";
import { notificationsService } from "../notifications/notifications.service.js";
import { registrationService } from "../registration/registration.service.js";
import {
  AppointmentCheckInInput,
  CreateAppointmentInput,
  ListAppointmentsQuery,
  UpdateAppointmentStatusInput,
} from "./appointments.validation.js";

// Where a booking may go next. A cancelled or missed booking can be put back on the schedule;
// a checked-in one is final (it became a visit).
const NEXT_STATUS: Record<AppointmentStatus, AppointmentStatus[]> = {
  scheduled: ["cancelled", "no_show"],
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
      // Confirmation now and a reminder the day before, if SMS is set up.
      await notificationsService.appointmentBooked(
        tx,
        {
          id: appointment.id,
          facilityId: appointment.facilityId,
          patientId: appointment.patientId,
          startTime: appointment.startTime,
          phone: appointment.patient?.phone ?? appointment.patientPhone,
          patientName: appointment.patient ? appointment.patient.givenName : (appointment.patientName ?? ""),
        },
        actor.id,
      );
      return appointment;
    }),

  // The patient arrived: opens their visit and puts them in the first queue, in one step. A booking
  // made with only a name gets linked to the registered patient here.
  checkIn: (actor: AuthUser, location: SessionLocation, id: string, input: AppointmentCheckInInput) =>
    prisma.$transaction(async (tx) => {
      const current = await appointmentsRepository.find(id, tx);
      if (!current || current.facilityId !== location.facility.id) throw notFound("Appointment");
      if (current.patientId && current.patientId !== input.patientId) {
        throw badRequest("PATIENT_MISMATCH", "This appointment was booked for a different patient");
      }
      // Claim the booking first, so two clerks can't check it in twice.
      if (!(await appointmentsRepository.claimForCheckIn(id, input.patientId, tx))) {
        throw conflict("INVALID_STATUS_CHANGE", current.status === "checked_in" ? "This patient is already checked in" : `This appointment is ${current.status.replace("_", " ")}`);
      }
      const result = await registrationService.checkIn(actor, location, input, tx);
      await notificationsService.setReminderActive(tx, id, false, "Appointment checked in");
      const appointment = await appointmentsRepository.update(id, { visitId: result.visit.id }, tx);
      await auditService.record(
        { action: "appointment.checked_in", entityType: "appointment", entityId: id, patientId: input.patientId, metadata: { visitId: result.visit.id } },
        tx,
      );
      return { ...result, appointment };
    }),

  updateStatus: (location: SessionLocation, id: string, input: UpdateAppointmentStatusInput) =>
    prisma.$transaction(async (tx) => {
      const current = await appointmentsRepository.find(id, tx);
      if (!current || current.facilityId !== location.facility.id) throw notFound("Appointment");
      if (!NEXT_STATUS[current.status].includes(input.status)) {
        throw conflict("INVALID_STATUS_CHANGE", `A ${current.status.replace("_", " ")} appointment can't become ${input.status.replace("_", " ")}`);
      }
      const appointment = await appointmentsRepository.update(id, { status: input.status }, tx);
      await notificationsService.setReminderActive(tx, id, input.status === "scheduled", `Appointment ${input.status.replace("_", " ")}`);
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
