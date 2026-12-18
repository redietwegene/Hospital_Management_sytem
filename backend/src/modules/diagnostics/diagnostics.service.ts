import { DbClient, prisma } from "../../config/database.js";
import { LocationService, OrderCategory, OrderItemStatus, Prisma } from "../../generated/prisma/client.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { canSeeMoney } from "../billing/billing.access.js";
import { billingRepository } from "../billing/billing.repository.js";
import { computeFlags, DIAGNOSTIC_PERMISSIONS, TestParameter } from "../clinical/clinical.types.js";
import { toPatientSummary } from "../patients/patients.types.js";
import { notificationsService } from "../notifications/notifications.service.js";
import { registrationRepository } from "../registration/registration.repository.js";
import { ancestorIds } from "../registration/routing.js";
import { SessionLocation } from "../settings/settings.types.js";
import { diagnosticsRepository, WorklistItemRow } from "./diagnostics.repository.js";
import { CancelItemInput, ResultsInput } from "./diagnostics.validation.js";

const RETURN_SERVICES: LocationService[] = ["consultation", "emergency", "inpatient"];

const stateChanged = () => conflict("ITEM_STATE_CHANGED", "This test was just updated by someone else. Refresh and try again.");

const has = (user: AuthUser, key: Parameters<AuthUser["permissions"]["includes"]>[0]) => user.permissions.includes(key);

// The user's location and the groups above it: a lab room also works its department's list.
const workingIds = async (location: SessionLocation) => {
  const locations = await registrationRepository.listFacilityLocations(location.facility.id);
  return [location.id, ...ancestorIds(new Map(locations.map((l) => [l.id, l])), location.id)];
};

const loadItem = async (user: AuthUser, location: SessionLocation | undefined, id: string, step: "collect" | "result" | "verify") => {
  const item = await diagnosticsRepository.findItem(id);
  if (!item) throw notFound("Test");
  if (!has(user, DIAGNOSTIC_PERMISSIONS[item.category][step])) throw forbidden();
  if (!location || !(await workingIds(location)).includes(item.performLocationId)) {
    throw forbidden("WRONG_LOCATION", "This test is done at another location");
  }
  return item;
};

const isHeldForPayment = (item: WorklistItemRow) => item.charge?.status === "unpaid" && !!item.charge.queueEntryId;

const paymentRequired = () => conflict("PAYMENT_REQUIRED", "This patient must pay at the cashier before this test");

// Once nothing is left to collect for a lab / radiology queue step, the patient is done there
// (they wait for results elsewhere). If every test of the step was cancelled, the step is cancelled.
const finishQueueStep = async (queueEntryId: string | null, actorId: string, db: DbClient) => {
  if (!queueEntryId || !(await diagnosticsRepository.findOpenEntry(queueEntryId, db))) return;
  const items = await diagnosticsRepository.itemsOfEntry(queueEntryId, db);
  if (items.some((i) => i.status === "ordered")) return;
  const allCancelled = items.every((i) => i.status === "cancelled");
  await diagnosticsRepository.closeEntry(
    queueEntryId,
    allCancelled
      ? { status: "cancelled", cancelReason: "Tests cancelled", completedAt: new Date(), awaitingPayment: false }
      : { status: "completed", completedAt: new Date(), servedBy: actorId, awaitingPayment: false },
    db,
  );
};

// When every test of an order has its result released, the patient goes back to the clinician who
// ordered it (assigned to them), marked "Results ready". No new fees: this is the same consultation.
const returnToClinician = async (orderId: string, actorId: string, db: DbClient) => {
  const order = await diagnosticsRepository.findOrder(orderId, db);
  if (!order || order.returnedAt) return;
  if (!order.items.every((i) => i.status === "verified" || i.status === "cancelled")) return;
  if (!(await diagnosticsRepository.markReturned(orderId, db))) return;
  if (!order.items.some((i) => i.status === "verified")) return;
  // Tell the patient (once per order) that results are ready — no medical details in the SMS.
  const patient = await diagnosticsRepository.findPatientContact(order.patientId, db);
  await notificationsService.queue(db, {
    type: "results_ready",
    relatedId: orderId,
    patientId: order.patientId,
    facilityId: order.visit.facilityId,
    phone: patient?.isUnknown ? null : (patient?.phone ?? null),
    patientName: patient?.givenName ?? "",
    actorId,
  });
  if (order.visit.status !== "active") return;

  // Still with the clinician (e.g. emergency patient kept in the room): just flag it.
  const open = await diagnosticsRepository.openEntryAt(order.visitId, order.locationId, db);
  if (open) {
    await diagnosticsRepository.setEntryNote(open.id, open.note ? `${open.note} · Results ready` : "Results ready", db);
    return;
  }
  const place = await diagnosticsRepository.findLocation(order.locationId, db);
  const service = RETURN_SERVICES.find((s) => place?.services.includes(s)) ?? place?.services[0];
  if (!place?.isActive || !service) return;

  const entry = await registrationRepository.createEntry(
    {
      visitId: order.visitId,
      patientId: order.patientId,
      locationId: place.id,
      service,
      priority: order.visit.triageCategory,
      assignedToId: order.orderedById,
      fromLocationId: order.items.find((i) => i.status === "verified")!.performLocationId,
      note: "Results ready",
      createdBy: actorId,
    },
    db,
  );
  await auditService.record(
    {
      action: "clinical.order.results_returned",
      entityType: "clinical_order",
      entityId: orderId,
      patientId: order.patientId,
      metadata: { queueEntryId: entry.id, location: place.name },
    },
    db,
  );
};

// Lab and radiology staff see whether a test is paid, not how much it costs (unless they do billing too).
const present = <T extends WorklistItemRow>(user: AuthUser, item: T) => ({
  ...item,
  charge: item.charge && !canSeeMoney(user) ? { status: item.charge.status } : item.charge,
  awaitingPayment: isHeldForPayment(item),
});

const toWorkItem = (
  user: AuthUser,
  item: WorklistItemRow,
  patients: Map<string, ReturnType<typeof toPatientSummary>>,
  visits: Map<string, { type: string; status: string; triageCategory: string | null }>,
) => ({
  ...present(user, item),
  patient: patients.get(item.patientId) ?? null,
  visit: visits.get(item.visitId) ?? null,
});

export const diagnosticsService = {
  // Tests to do at the user's location, most urgent first.
  worklist: async (user: AuthUser, location: SessionLocation, category: OrderCategory, view: "active" | "done") => {
    const perms = DIAGNOSTIC_PERMISSIONS[category];
    if (![perms.worklist, perms.collect, perms.result, perms.verify].some((p) => has(user, p))) throw forbidden();
    const statuses: OrderItemStatus[] = view === "active" ? ["ordered", "collected", "resulted"] : ["verified", "cancelled"];
    const items = await diagnosticsRepository.worklist(
      await workingIds(location),
      category,
      statuses,
      view === "done" ? new Date(Date.now() - 24 * 60 * 60 * 1000) : undefined,
    );
    const [patients, visits] = await Promise.all([
      diagnosticsRepository.patients([...new Set(items.map((i) => i.patientId))]),
      diagnosticsRepository.visits([...new Set(items.map((i) => i.visitId))]),
    ]);
    const patientMap = new Map(patients.map((p) => [p.id, toPatientSummary(p)]));
    const visitMap = new Map(visits.map((v) => [v.id, v]));
    const rank = (i: WorklistItemRow) =>
      (visitMap.get(i.visitId)?.type === "emergency" ? 0 : 2) + (i.order.priority === "urgent" ? 0 : 1);
    return items
      .sort((a, b) =>
        view === "done"
          ? (b.verifiedAt ?? b.createdAt).getTime() - (a.verifiedAt ?? a.createdAt).getTime()
          : rank(a) - rank(b) || a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map((i) => toWorkItem(user, i, patientMap, visitMap));
  },

  // Sample taken / study performed.
  collect: async (user: AuthUser, location: SessionLocation, id: string) => {
    const item = await loadItem(user, location, id, "collect");
    if (item.status !== "ordered") throw stateChanged();
    if (isHeldForPayment(item)) throw paymentRequired();
    await prisma.$transaction(async (tx) => {
      if (!(await diagnosticsRepository.transitionItem(id, ["ordered"], { status: "collected", collectedAt: new Date(), collectedBy: user.id }, tx))) {
        throw stateChanged();
      }
      await finishQueueStep(item.queueEntryId, user.id, tx);
      await auditService.record(
        { action: `${item.category === "laboratory" ? "lab.sample.collected" : "radiology.study.performed"}`, entityType: "order_item", entityId: id, patientId: item.patientId },
        tx,
      );
    });
    return present(user, (await diagnosticsRepository.findItem(id))!);
  },

  // Enter (or correct, until verified) results / the report; optionally verify at once.
  saveResults: async (user: AuthUser, location: SessionLocation, id: string, input: ResultsInput) => {
    const item = await loadItem(user, location, id, "result");
    if (!["ordered", "collected", "resulted"].includes(item.status)) throw stateChanged();
    if (item.status === "ordered" && isHeldForPayment(item)) throw paymentRequired();
    if (input.verify && !has(user, DIAGNOSTIC_PERMISSIONS[item.category].verify)) throw forbidden();

    let data: Prisma.OrderItemUncheckedUpdateInput;
    if (item.category === "laboratory") {
      const parameters = (item.test.parameters ?? []) as unknown as TestParameter[];
      const known = new Map(parameters.map((p) => [p.code, p]));
      const results = Object.fromEntries(Object.entries(input.results ?? {}).filter(([, v]) => v !== ""));
      const unknown = Object.keys(results).filter((code) => !known.has(code));
      if (unknown.length > 0 && parameters.length > 0) throw badRequest("INVALID_RESULT", `Unknown result fields: ${unknown.join(", ")}`);
      for (const [code, value] of Object.entries(results)) {
        const p = known.get(code);
        if (p?.kind === "number" && Number.isNaN(Number(value))) throw badRequest("INVALID_RESULT", `${p.name} must be a number`);
        if (p?.kind === "choice" && !p.options?.some((o) => o.toLowerCase() === value.toLowerCase())) {
          throw badRequest("INVALID_RESULT", `${p.name}: choose one of ${p.options?.join(", ")}`);
        }
      }
      if (Object.keys(results).length === 0 && !input.comment) throw badRequest("RESULT_REQUIRED", "Enter at least one result");
      data = { results, flags: computeFlags(parameters, results), resultComment: input.comment ?? null };
    } else {
      if (!input.findings && !input.impression) throw badRequest("RESULT_REQUIRED", "Write the findings or the impression");
      data = { findings: input.findings ?? null, impression: input.impression ?? null };
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const ok = await diagnosticsRepository.transitionItem(
        id,
        ["ordered", "collected", "resulted"],
        {
          ...data,
          status: input.verify ? "verified" : "resulted",
          resultedAt: now,
          resultedBy: user.id,
          ...(item.collectedAt ? {} : { collectedAt: now, collectedBy: user.id }),
          ...(input.verify ? { verifiedAt: now, verifiedBy: user.id } : {}),
        },
        tx,
      );
      if (!ok) throw stateChanged();
      await finishQueueStep(item.queueEntryId, user.id, tx);
      await auditService.record(
        {
          action: input.verify ? "diagnostics.result.verified" : "diagnostics.result.entered",
          entityType: "order_item",
          entityId: id,
          patientId: item.patientId,
          before: item.status === "resulted" ? { results: item.results, findings: item.findings, impression: item.impression } : undefined,
          after: data,
        },
        tx,
      );
      if (input.verify) await returnToClinician(item.orderId, user.id, tx);
    });
    return present(user, (await diagnosticsRepository.findItem(id))!);
  },

  // Checked and released to the doctor.
  verify: async (user: AuthUser, location: SessionLocation, id: string) => {
    const item = await loadItem(user, location, id, "verify");
    if (item.status !== "resulted") throw stateChanged();
    await prisma.$transaction(async (tx) => {
      if (!(await diagnosticsRepository.transitionItem(id, ["resulted"], { status: "verified", verifiedAt: new Date(), verifiedBy: user.id }, tx))) {
        throw stateChanged();
      }
      await auditService.record({ action: "diagnostics.result.verified", entityType: "order_item", entityId: id, patientId: item.patientId }, tx);
      await returnToClinician(item.orderId, user.id, tx);
    });
    return present(user, (await diagnosticsRepository.findItem(id))!);
  },

  // By the ordering side (clinical.orders.cancel) or the lab / radiology head, before results exist.
  // An unpaid fee is cancelled with it; a paid one stays for the cashier to refund.
  cancel: async (user: AuthUser, id: string, input: CancelItemInput) => {
    const item = await diagnosticsRepository.findItem(id);
    if (!item) throw notFound("Test");
    if (!has(user, "clinical.orders.cancel") && !has(user, DIAGNOSTIC_PERMISSIONS[item.category].verify)) throw forbidden();
    if (!["ordered", "collected"].includes(item.status)) {
      throw conflict("ITEM_NOT_CANCELLABLE", "Tests with results can't be cancelled");
    }
    await prisma.$transaction(async (tx) => {
      if (!(await diagnosticsRepository.transitionItem(id, ["ordered", "collected"], { status: "cancelled", cancelReason: input.reason }, tx))) {
        throw stateChanged();
      }
      await diagnosticsRepository.cancelUnpaidCharge(id, user.id, tx);
      if (item.queueEntryId) {
        const release = await billingRepository.releasableEntries([item.queueEntryId], tx);
        if (release.length > 0) await registrationRepository.setAwaitingPayment(release, false, tx);
      }
      await finishQueueStep(item.queueEntryId, user.id, tx);
      await auditService.record(
        { action: "clinical.order_item.cancelled", entityType: "order_item", entityId: id, patientId: item.patientId, metadata: { reason: input.reason, test: item.test.code } },
        tx,
      );
      await returnToClinician(item.orderId, user.id, tx);
    });
    return present(user, (await diagnosticsRepository.findItem(id))!);
  },
};
