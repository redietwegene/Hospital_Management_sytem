import { DbClient, prisma } from "../../config/database.js";
import { LocationService, QueueStatus } from "../../generated/prisma/client.js";
import { ageInYears } from "../../utils/age.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { billingService } from "../billing/billing.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { patientsRepository } from "../patients/patients.repository.js";
import { patientsService } from "../patients/patients.service.js";
import { toPatientSummary } from "../patients/patients.types.js";
import { SessionLocation } from "../settings/settings.types.js";
import { QueueEntryRow, registrationRepository } from "./registration.repository.js";
import { canServe, priorityRank } from "./registration.types.js";
import { CheckInInput, CompleteEntryInput, Destination, EmergencyAdmitInput, EndVisitInput } from "./registration.validation.js";
import { ancestorIds, canWorkAt, descendantIds, destinationKey, rankSuggestions } from "./routing.js";

// Someone counts as "on duty" at a place if they used the app there within this window.
const ON_DUTY_WINDOW_MS = 30 * 60 * 1000;

const stateChanged = () =>
  conflict("QUEUE_STATE_CHANGED", "This patient's queue status was just changed by someone else. Refresh and try again.");

type FacilityLocations = Awaited<ReturnType<typeof registrationRepository.listFacilityLocations>>;

const loadTree = async (facilityId: string) => {
  const locations = await registrationRepository.listFacilityLocations(facilityId);
  return { locations, byId: new Map(locations.map((l) => [l.id, l])) };
};

// Groups above `locationId` whose shared queue for `service` the location's staff also serve.
const sharedQueueIds = (tree: { byId: Map<string, FacilityLocations[number]> }, locationId: string, services: LocationService[]) =>
  ancestorIds(tree.byId, locationId).filter((id) => {
    const group = tree.byId.get(id);
    return group?.isActive && group.services.some((s) => services.includes(s));
  });

const toQueueItem = (entry: QueueEntryRow, locationNames: Map<string, string>, currentLocationId: string) => ({
  ...entry,
  patient: toPatientSummary(entry.patient),
  // Waiting in a group's shared queue rather than this room's own queue.
  shared: entry.locationId !== currentLocationId,
  sharedQueueName: entry.locationId !== currentLocationId ? (locationNames.get(entry.locationId) ?? "") : null,
  fromLocation: entry.fromLocationId
    ? { id: entry.fromLocationId, name: locationNames.get(entry.fromLocationId) ?? "" }
    : null,
});

// Checks a destination: active location in this facility offering the service, an active
// specialty, and an assigned clinician who works there.
const validateDestination = async (destination: Destination, location: SessionLocation) => {
  const tree = await loadTree(location.facility.id);
  const target = tree.byId.get(destination.locationId);
  if (!target || !target.isActive) throw badRequest("INVALID_DESTINATION", "Choose an active location in this facility");
  if (!target.services.includes(destination.service)) {
    throw badRequest("INVALID_DESTINATION", `${target.name} does not offer this service`);
  }
  if (destination.specialtyId) {
    const specialty = await registrationRepository.findSpecialty(destination.specialtyId);
    if (!specialty || !specialty.isActive) throw badRequest("INVALID_SPECIALTY", "Unknown or inactive specialty");
  }
  if (destination.assignedToId) {
    const clinician = await registrationRepository.findUserForAssignment(destination.assignedToId);
    const allowed =
      clinician?.status === "active" &&
      canWorkAt(
        { allLocations: clinician.allLocations, locationIds: clinician.locations.map((l) => l.locationId) },
        target.id,
        ancestorIds(tree.byId, target.id),
        descendantIds(tree.locations, target.id),
      );
    if (!allowed) throw badRequest("INVALID_ASSIGNEE", `This clinician doesn't work at ${target.name}`);
  }
  return { ...target, chain: [target.id, ...ancestorIds(tree.byId, target.id)] };
};

// Adds the hospital's charges for joining this queue and holds the step if payment comes first.
const applyCharges = async (
  entry: QueueEntryRow,
  visit: Parameters<typeof billingService.applyChargeRules>[0]["visit"],
  chain: string[],
  location: SessionLocation,
  actorId: string,
  db: DbClient,
) => {
  const { awaitingPayment } = await billingService.applyChargeRules(
    { visit, entry, locationChain: chain, currency: location.facility.currency, actorId },
    db,
  );
  return { ...entry, awaitingPayment };
};

const paymentRequired = () =>
  conflict("PAYMENT_REQUIRED", "This patient must pay at the cashier before this step");

const entryFields = (destination: Destination) => ({
  locationId: destination.locationId,
  service: destination.service,
  note: destination.note,
  specialtyId: destination.specialtyId ?? null,
  assignedToId: destination.assignedToId ?? null,
});

// Loads an entry the user may work on: queued at their location, or waiting in a shared queue of a
// group containing their location.
const loadEntryForAction = async (user: AuthUser, location: SessionLocation, entryId: string) => {
  const entry = await registrationRepository.findEntry(entryId);
  if (!entry) throw notFound("Queue entry");
  if (!canServe(user, entry.service)) throw forbidden();
  if (entry.locationId !== location.id) {
    const tree = await loadTree(location.facility.id);
    if (!ancestorIds(tree.byId, location.id).includes(entry.locationId)) {
      throw forbidden("WRONG_LOCATION", "This patient is queued at another location");
    }
  }
  return entry;
};

const transition = async (
  entryId: string,
  from: QueueStatus[],
  data: Parameters<typeof registrationRepository.transitionEntry>[2],
  db: DbClient = prisma,
) => {
  if (!(await registrationRepository.transitionEntry(entryId, from, data, db))) throw stateChanged();
};

export const registrationService = {
  // Opens a visit and puts the patient in the first queue.
  // Pass `tx` to run inside a larger transaction (e.g. checking in an appointment).
  checkIn: async (actor: AuthUser, location: SessionLocation, input: CheckInInput, tx?: DbClient) => {
    const patient = await patientsRepository.findDetail(input.patientId);
    if (!patient || !patient.isActive) throw notFound("Patient");

    const active = await registrationRepository.findActiveVisit(patient.id);
    if (active) {
      throw conflict("ACTIVE_VISIT_EXISTS", "This patient already has an open visit", [
        { field: "visitId", code: active.id },
      ]);
    }
    const destination = await validateDestination(input.destination, location);

    const run = async (tx: DbClient) => {
      const visit = await registrationRepository.createVisit(
        {
          patientId: patient.id,
          facilityId: location.facility.id,
          type: input.type,
          paymentMode: input.paymentMode,
          checkInLocationId: location.id,
          createdBy: actor.id,
        },
        tx,
      );
      const created = await registrationRepository.createEntry(
        {
          ...entryFields(input.destination),
          visitId: visit.id,
          patientId: patient.id,
          fromLocationId: location.id,
          // Emergency visits jump the queue until triage sets a category.
          priority: input.type === "emergency" ? "emergency" : null,
          createdBy: actor.id,
        },
        tx,
      );
      const entry = await applyCharges(created, visit, destination.chain, location, actor.id, tx);
      await auditService.record(
        {
          action: "visit.checked_in",
          entityType: "visit",
          entityId: visit.id,
          patientId: patient.id,
          metadata: { destination: destination.name, service: input.destination.service },
        },
        tx,
      );
      return { visit, entry: toQueueItem(entry, new Map([[location.id, location.name]]), entry.locationId) };
    };
    return tx ? run(tx) : prisma.$transaction(run);
  },

  // Emergency: whoever receives the patient (often a doctor) registers, admits and starts care in
  // one step at their own location. The patient is never held for payment; fees are settled later.
  emergencyAdmit: async (actor: AuthUser, location: SessionLocation, input: EmergencyAdmitInput) => {
    const service: LocationService | null = location.services.includes("emergency")
      ? "emergency"
      : location.services.includes("triage")
        ? "triage"
        : null;
    if (!service) {
      throw badRequest("NOT_EMERGENCY_LOCATION", `${location.name} doesn't offer emergency or triage services`);
    }
    if (input.patientId) {
      const existing = await patientsRepository.findDetail(input.patientId);
      if (!existing || !existing.isActive) throw notFound("Patient");
      const active = await registrationRepository.findActiveVisit(existing.id);
      if (active) {
        throw conflict("ACTIVE_VISIT_EXISTS", "This patient already has an open visit", [{ field: "visitId", code: active.id }]);
      }
    }
    const tree = await loadTree(location.facility.id);

    return prisma.$transaction(async (tx) => {
      const patientId = input.patientId ?? (await patientsService.createEmergency(actor, location, input.newPatient!, tx)).id;
      const patient = (await patientsRepository.findDetail(patientId, tx))!;
      const visit = await registrationRepository.createVisit(
        {
          patientId: patient.id,
          facilityId: location.facility.id,
          type: "emergency",
          paymentMode: input.paymentMode,
          checkInLocationId: location.id,
          createdBy: actor.id,
        },
        tx,
      );
      const now = new Date();
      const created = await registrationRepository.createEntry(
        {
          visitId: visit.id,
          patientId: patient.id,
          locationId: location.id,
          service,
          priority: "emergency",
          // Already with the person admitting them.
          status: "in_progress",
          calledAt: now,
          startedAt: now,
          calledBy: actor.id,
          servedBy: actor.id,
          createdBy: actor.id,
        },
        tx,
      );
      const entry = await applyCharges(created, visit, [location.id, ...ancestorIds(tree.byId, location.id)], location, actor.id, tx);
      await auditService.record(
        { action: "visit.emergency_admitted", entityType: "visit", entityId: visit.id, patientId: patient.id },
        tx,
      );
      return {
        patient: toPatientSummary(patient),
        visit,
        entry: toQueueItem(entry, new Map([[location.id, location.name]]), location.id),
      };
    });
  },

  // Open entries at the user's location and waiting patients in shared group queues above it.
  // Order: most urgent, then patients assigned to this user, then longest waiting.
  listQueue: async (user: AuthUser, location: SessionLocation, service?: LocationService) => {
    const services = (service ? [service] : location.services).filter((s) => canServe(user, s));
    if (services.length === 0) return [];

    const tree = await loadTree(location.facility.id);
    const shared = sharedQueueIds(tree, location.id, services);
    const entries = await registrationRepository.listOpenEntries(location.id, shared, services);
    const names = new Map([...tree.byId.values()].map((l) => [l.id, l.name]));
    const mineFirst = (e: QueueEntryRow) => (e.assignedTo?.id === user.id ? 0 : 1);
    return entries
      .sort(
        (a, b) =>
          Number(a.awaitingPayment) - Number(b.awaitingPayment) ||
          priorityRank(a.priority) - priorityRank(b.priority) ||
          mineFirst(a) - mineFirst(b) ||
          a.enteredAt.getTime() - b.enteredAt.getTime(),
      )
      .map((e) => toQueueItem(e, names, location.id));
  },

  // Calling or starting a patient from a shared queue moves them to the user's own room,
  // so no one else can take them.
  call: async (user: AuthUser, location: SessionLocation, entryId: string) => {
    const entry = await loadEntryForAction(user, location, entryId);
    if (entry.awaitingPayment) throw paymentRequired();
    await transition(entryId, ["waiting", "called"], {
      status: "called",
      calledAt: new Date(),
      calledBy: user.id,
      locationId: location.id,
    });
    return registrationRepository.findEntry(entryId);
  },

  start: async (user: AuthUser, location: SessionLocation, entryId: string) => {
    const entry = await loadEntryForAction(user, location, entryId);
    if (entry.awaitingPayment) throw paymentRequired();
    await transition(entryId, ["waiting", "called"], {
      status: "in_progress",
      startedAt: new Date(),
      servedBy: user.id,
      locationId: location.id,
    });
    return registrationRepository.findEntry(entryId);
  },

  // Puts a called / in-progress patient back in the waiting list (e.g. stepped out).
  requeue: async (user: AuthUser, location: SessionLocation, entryId: string) => {
    await loadEntryForAction(user, location, entryId);
    await transition(entryId, ["called", "in_progress"], { status: "waiting", calledAt: null, startedAt: null });
    return registrationRepository.findEntry(entryId);
  },

  cancel: async (user: AuthUser, location: SessionLocation, entryId: string, reason: string) => {
    const entry = await loadEntryForAction(user, location, entryId);
    await prisma.$transaction(async (tx) => {
      await transition(
        entryId,
        ["waiting", "called", "in_progress"],
        { status: "cancelled", cancelReason: reason, completedAt: new Date() },
        tx,
      );
      await auditService.record(
        { action: "queue.cancelled", entityType: "queue_entry", entityId: entryId, patientId: entry.patient.id, metadata: { reason } },
        tx,
      );
    });
    return registrationRepository.findEntry(entryId);
  },

  // Finishes this step and optionally sends the patient on or closes the visit.
  // Pass `tx` to run inside a larger transaction (e.g. saving a triage assessment).
  complete: async (
    user: AuthUser,
    location: SessionLocation,
    entryId: string,
    input: CompleteEntryInput,
    tx?: DbClient,
  ) => {
    const entry = await loadEntryForAction(user, location, entryId);
    if (entry.visit.status !== "active") throw conflict("VISIT_CLOSED", "This visit is already closed");
    const target = input.next ? await validateDestination(input.next, location) : null;

    const run = async (db: DbClient) => {
      await transition(
        entryId,
        ["called", "in_progress"],
        { status: "completed", completedAt: new Date(), servedBy: user.id },
        db,
      );

      let next = null;
      if (target && input.next) {
        const visit = (await registrationRepository.findVisit(entry.visitId, db))!;
        const created = await registrationRepository.createEntry(
          {
            ...entryFields(input.next),
            visitId: entry.visitId,
            patientId: entry.patient.id,
            fromLocationId: location.id,
            priority: visit.triageCategory ?? entry.priority,
            createdBy: user.id,
          },
          db,
        );
        next = await applyCharges(created, visit, target.chain, location, user.id, db);
      }
      if (input.endVisit) {
        await registrationRepository.cancelOpenEntries(entry.visitId, "Visit closed", db);
        await registrationRepository.updateVisit(entry.visitId, { status: "completed", endedAt: new Date() }, db);
      }
      await auditService.record(
        {
          action: "queue.completed",
          entityType: "queue_entry",
          entityId: entryId,
          patientId: entry.patient.id,
          metadata: {
            sentTo: target?.name ?? null,
            service: input.next?.service ?? null,
            assignedToId: input.next?.assignedToId ?? null,
            endVisit: input.endVisit,
          },
        },
        db,
      );
      return next;
    };

    const next = tx ? await run(tx) : await prisma.$transaction(run);
    return { completedId: entryId, next };
  },

  getVisit: async (id: string) => {
    const visit = await registrationRepository.findVisitDetail(id);
    if (!visit) throw notFound("Visit");
    return { ...visit, patient: toPatientSummary(visit.patient) };
  },

  endVisit: async (id: string, input: EndVisitInput) => {
    const visit = await registrationRepository.findVisit(id);
    if (!visit) throw notFound("Visit");
    if (visit.status !== "active") throw conflict("VISIT_CLOSED", "This visit is already closed");

    await prisma.$transaction(async (tx) => {
      await registrationRepository.cancelOpenEntries(id, input.status === "cancelled" ? "Visit cancelled" : "Visit closed", tx);
      await registrationRepository.updateVisit(id, { status: input.status, endedAt: new Date() }, tx);
      await auditService.record(
        { action: `visit.${input.status}`, entityType: "visit", entityId: id, patientId: visit.patientId },
        tx,
      );
    });
    return registrationService.getVisit(id);
  },

  // Where a patient can be sent from here: every location with services (with how many are
  // waiting and which clinicians work there, on duty first) and ranked suggestions.
  destinations: async (location: SessionLocation, patientId?: string, specialtyId?: string) => {
    const [tree, routes, waitingRows, clinicians, sessions, patient] = await Promise.all([
      loadTree(location.facility.id),
      registrationRepository.listRoutes(location.id),
      registrationRepository.countWaiting(location.facility.id),
      registrationRepository.listClinicians(),
      registrationRepository.listRecentSessions(new Date(Date.now() - ON_DUTY_WINDOW_MS)),
      patientId ? patientsRepository.findDetail(patientId) : null,
    ]);
    const waiting = new Map(waitingRows.map((r) => [destinationKey(r.locationId, r.service), r.count]));
    const onDuty = new Map<string, Set<string>>(); // locationId → user ids
    for (const s of sessions) {
      if (!s.locationId) continue;
      onDuty.set(s.locationId, (onDuty.get(s.locationId) ?? new Set()).add(s.userId));
    }

    const serviceLocations = tree.locations.filter((l) => l.isActive && l.services.length > 0);
    const locations = serviceLocations.map((l) => {
      const ancestors = ancestorIds(tree.byId, l.id);
      const descendants = descendantIds(tree.locations, l.id);
      // A group's shared queue is served by whoever is on duty in the rooms inside it.
      const dutyPlaces = [l.id, ...descendants];
      const staff = clinicians
        .filter((c) =>
          canWorkAt({ allLocations: c.allLocations, locationIds: c.locations.map((x) => x.locationId) }, l.id, ancestors, descendants),
        )
        .map((c) => ({
          id: c.id,
          title: c.title,
          givenName: c.givenName,
          familyName: c.familyName,
          profession: c.profession,
          specialty: c.specialty,
          onDuty: dutyPlaces.some((p) => onDuty.get(p)?.has(c.id)),
        }))
        .sort((a, b) => Number(b.onDuty) - Number(a.onDuty));
      return {
        id: l.id,
        code: l.code,
        name: l.name,
        parentId: l.parentId,
        services: l.services,
        specialty: l.specialty,
        waiting: Object.fromEntries(l.services.map((s) => [s, waiting.get(destinationKey(l.id, s)) ?? 0])),
        clinicians: staff,
      };
    });

    // Rooms where a specialist of the needed kind is signed in right now (the room itself, not the
    // groups above it — the patient should go to where that specialist actually is).
    const specialists = new Set(clinicians.filter((c) => specialtyId && c.specialty?.id === specialtyId).map((c) => c.id));
    const specialistLocationIds = new Set(
      [...onDuty.entries()].filter(([, users]) => [...users].some((u) => specialists.has(u))).map(([locationId]) => locationId),
    );
    const suggestions = rankSuggestions({
      locations: serviceLocations,
      routes,
      age: patient ? ageInYears(patient.birthDate) : null,
      specialtyId: specialtyId ?? null,
      specialistLocationIds,
      waiting,
      excludeLocationId: location.id,
    });
    return { suggestions, locations };
  },
};
