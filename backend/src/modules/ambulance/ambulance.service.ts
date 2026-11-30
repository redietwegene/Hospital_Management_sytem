import { prisma } from "../../config/database.js";
import { DispatchStatus } from "../../generated/prisma/client.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { SessionLocation } from "../auth/auth.types.js";
import { ambulanceRepository } from "./ambulance.repository.js";
import { CreateAmbulanceInput, DispatchAmbulanceInput, UpdateDispatchStatusInput } from "./ambulance.validation.js";

// Where a trip may go next. Completed and cancelled trips are final.
const NEXT_STATUS: Record<DispatchStatus, DispatchStatus[]> = {
  en_route: ["arrived", "cancelled"],
  arrived: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const ambulanceService = {
  getAmbulances: (location: SessionLocation) => ambulanceRepository.findAmbulances(location.facility.id),

  createAmbulance: (location: SessionLocation, input: CreateAmbulanceInput) =>
    prisma.$transaction(async (tx) => {
      const ambulance = await ambulanceRepository.createAmbulance(
        { facilityId: location.facility.id, vehicleNumber: input.vehicleNumber, model: input.model },
        tx,
      );
      await auditService.record({ action: "ambulance.added", entityType: "ambulance", entityId: ambulance.id, after: ambulance }, tx);
      return ambulance;
    }),

  getDispatches: (location: SessionLocation) => ambulanceRepository.findDispatches(location.facility.id),

  dispatchAmbulance: (location: SessionLocation, input: DispatchAmbulanceInput) =>
    prisma.$transaction(async (tx) => {
      const ambulance = await ambulanceRepository.lockAmbulance(input.ambulanceId, tx);
      if (!ambulance || !ambulance.is_active || ambulance.facility_id !== location.facility.id) throw notFound("Ambulance");
      if (ambulance.status !== "available") {
        throw conflict("AMBULANCE_UNAVAILABLE", `This ambulance is ${ambulance.status === "dispatched" ? "already out" : "in maintenance"}`);
      }
      if (input.driverId && !(await ambulanceRepository.findActiveUser(input.driverId, tx))) {
        throw badRequest("INVALID_DRIVER", "Driver not found or inactive");
      }

      const dispatch = await ambulanceRepository.createDispatch(
        {
          ambulanceId: ambulance.id,
          driverId: input.driverId,
          pickupLocation: input.pickupLocation,
          patientName: input.patientName,
          emergencyDetails: input.emergencyDetails,
        },
        tx,
      );
      await ambulanceRepository.updateAmbulanceStatus(ambulance.id, "dispatched", tx);
      await auditService.record({ action: "ambulance.dispatched", entityType: "ambulance_dispatch", entityId: dispatch.id }, tx);
      return dispatch;
    }),

  updateDispatchStatus: (location: SessionLocation, id: string, input: UpdateDispatchStatusInput) =>
    prisma.$transaction(async (tx) => {
      const current = await ambulanceRepository.findDispatch(id, tx);
      if (!current || current.ambulance.facilityId !== location.facility.id) throw notFound("Dispatch");
      if (!NEXT_STATUS[current.status].includes(input.status)) {
        throw conflict("INVALID_STATUS_CHANGE", `A trip that is ${current.status.replace("_", " ")} can't become ${input.status.replace("_", " ")}`);
      }

      const dispatch = await ambulanceRepository.updateDispatch(
        id,
        { status: input.status, ...(input.status === "arrived" ? { arrivalTime: new Date() } : {}) },
        tx,
      );
      if (input.status === "completed" || input.status === "cancelled") {
        await ambulanceRepository.updateAmbulanceStatus(dispatch.ambulanceId, "available", tx);
      }
      await auditService.record(
        {
          action: `ambulance.${input.status}`,
          entityType: "ambulance_dispatch",
          entityId: dispatch.id,
          before: { status: current.status },
          after: { status: dispatch.status },
        },
        tx,
      );
      return dispatch;
    }),
};
