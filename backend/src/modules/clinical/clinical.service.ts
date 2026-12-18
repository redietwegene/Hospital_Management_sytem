import { DbClient, prisma } from "../../config/database.js";
import { OrderCategory, Prisma, TriageCategory } from "../../generated/prisma/client.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { canSeeMoney } from "../billing/billing.access.js";
import { billingRepository } from "../billing/billing.repository.js";
import { canHoldForPayment } from "../billing/payment-hold.js";
import { toPatientSummary } from "../patients/patients.types.js";
import { registrationRepository } from "../registration/registration.repository.js";
import { registrationService } from "../registration/registration.service.js";
import { priorityRank } from "../registration/registration.types.js";
import { SessionLocation } from "../settings/settings.types.js";
import { clinicalRepository, OrderItemRow } from "./clinical.repository.js";
import {
  DEFAULT_ORDER_PAYMENT,
  DIAGNOSTIC_PERMISSIONS,
  OrderPaymentSettings,
  orderPaymentKey,
  PERFORM_SERVICES,
} from "./clinical.types.js";
import {
  AddDiagnosisInput,
  CreateTestInput,
  ImportCodesInput,
  NoteInput,
  OrderPaymentInput,
  PlaceOrderInput,
  UpdateDiagnosisInput,
  UpdateTestInput,
} from "./clinical.validation.js";

type Person = { title?: string | null; givenName: string; familyName: string };
const fullName = (u: Person) => [u.title, u.givenName, u.familyName].filter(Boolean).join(" ");

const namesById = async (ids: (string | null | undefined)[]) => {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  const users = await clinicalRepository.userNames(unique);
  const names = new Map(users.map((u) => [u.id, fullName(u)]));
  return (id: string | null | undefined) => (id ? (names.get(id) ?? null) : null);
};

const facilityFor = async (location: SessionLocation | undefined) => {
  const facility = location
    ? await billingRepository.findFacility(location.facility.id)
    : await billingRepository.defaultFacility();
  if (!facility) throw badRequest("INVALID_FACILITY", "Facility not found");
  return facility;
};

const openVisit = async (visitId: string, db: DbClient = prisma) => {
  const visit = await clinicalRepository.findVisit(visitId, db);
  if (!visit) throw notFound("Visit");
  if (visit.status !== "active") throw conflict("VISIT_CLOSED", "This visit is already closed");
  return visit;
};

// Results are shown to clinicians only once verified; before that the item shows its progress only.
// Amounts only for billing staff; others see whether it is paid.
export const toItemView = (item: OrderItemRow, name: (id: string | null) => string | null, money: boolean) => {
  const released = item.status === "verified";
  return {
    id: item.id,
    orderId: item.orderId,
    category: item.category,
    status: item.status,
    test: item.test,
    results: released ? item.results : null,
    flags: released ? item.flags : null,
    resultComment: released ? item.resultComment : null,
    findings: released ? item.findings : null,
    impression: released ? item.impression : null,
    collectedAt: item.collectedAt,
    resultedAt: item.resultedAt,
    verifiedAt: item.verifiedAt,
    verifiedBy: name(item.verifiedBy),
    cancelReason: item.cancelReason,
    // Not paid yet and the test waits for it.
    awaitingPayment: item.charge?.status === "unpaid" && !!item.charge.queueEntryId,
    charge: item.charge
      ? { status: item.charge.status, ...(money ? { amountMinor: item.charge.amountMinor, currency: item.charge.currency } : {}) }
      : null,
  };
};

const getOrderPayment = async (facilityId: string): Promise<OrderPaymentSettings> => {
  const row = await clinicalRepository.getSetting(orderPaymentKey(facilityId));
  return { ...DEFAULT_ORDER_PAYMENT, ...((row?.value as Partial<OrderPaymentSettings> | undefined) ?? {}) };
};

const canManageCatalog = (user: AuthUser, category: OrderCategory) =>
  user.permissions.includes(DIAGNOSTIC_PERMISSIONS[category].catalog) || user.permissions.includes("billing.price_lists.manage");

// Prices are set by billing staff only, and shown to anyone with a billing privilege.
const guardPrice = (user: AuthUser, priceMinor: number | undefined) => {
  if (priceMinor !== undefined && !user.permissions.includes("billing.price_lists.manage")) {
    throw forbidden("PRICE_NOT_ALLOWED", "Only billing staff can set prices");
  }
};
const withPrice = <T extends { billableService: unknown }>(user: AuthUser, test: T) =>
  canSeeMoney(user) ? test : { ...test, billableService: null };

const SERVICE_PREFIX: Record<OrderCategory, string> = { laboratory: "LAB-", imaging: "IMG-" };

export const clinicalService = {
  // Everything the doctor needs on one screen for this visit.
  getChart: async (viewer: AuthUser, visitId: string) => {
    const visit = await clinicalRepository.findVisit(visitId);
    if (!visit) throw notFound("Visit");
    const [notes, diagnoses, orders, triage, history] = await Promise.all([
      clinicalRepository.listNotes(visitId),
      clinicalRepository.listDiagnoses(visitId),
      clinicalRepository.listOrders(visitId),
      clinicalRepository.latestTriage(visitId),
      clinicalRepository.patientHistory(visit.patientId, visitId),
    ]);
    const name = await namesById([
      ...notes.map((n) => n.authorId),
      ...diagnoses.map((d) => d.diagnosedBy),
      ...orders.map((o) => o.orderedById),
      ...orders.flatMap((o) => o.items.map((i) => i.verifiedBy)),
    ]);
    return {
      visit: {
        id: visit.id,
        type: visit.type,
        status: visit.status,
        paymentMode: visit.paymentMode,
        triageCategory: visit.triageCategory,
        startedAt: visit.startedAt,
        endedAt: visit.endedAt,
      },
      patient: toPatientSummary(visit.patient),
      triage,
      notes: notes.map((n) => ({ ...n, authorName: name(n.authorId) })),
      diagnoses: diagnoses.map((d) => ({ ...d, diagnosedByName: name(d.diagnosedBy) })),
      orders: orders.map(({ items, ...o }) => ({
        ...o,
        orderedByName: name(o.orderedById),
        items: items.map((i) => toItemView(i, name, canSeeMoney(viewer))),
      })),
      history,
    };
  },

  // ─── Notes ───

  // Each clinician keeps one note per visit and updates it as the consultation goes on.
  saveMyNote: async (actor: AuthUser, location: SessionLocation, visitId: string, input: NoteInput) => {
    const visit = await openVisit(visitId);
    const before = await clinicalRepository.findNote(visitId, actor.id);
    return prisma.$transaction(async (tx) => {
      const note = await clinicalRepository.upsertNote(
        { visitId, authorId: actor.id },
        { ...input, visitId, patientId: visit.patientId, authorId: actor.id, locationId: location.id },
        input,
        tx,
      );
      await auditService.record(
        {
          action: before ? "clinical.note.updated" : "clinical.note.created",
          entityType: "clinical_note",
          entityId: note.id,
          patientId: visit.patientId,
          before: before ?? undefined,
          after: note,
        },
        tx,
      );
      return { ...note, authorName: fullName(actor) };
    });
  },

  // ─── Diagnoses ───

  searchCodes: (q: string) => clinicalRepository.searchCodes(q),

  importCodes: async (input: ImportCodesInput) => {
    const unique = new Map(input.codes.map((c) => [c.code.toUpperCase(), c.title]));
    const codes = [...unique.keys()];
    let imported = 0;
    for (let i = 0; i < codes.length; i += 5000) {
      const chunk = codes.slice(i, i + 5000);
      imported += await clinicalRepository.importCodes(input.system, chunk, chunk.map((c) => unique.get(c)!));
    }
    await auditService.record({ action: "clinical.codes.imported", entityType: "diagnosis_code", metadata: { system: input.system, count: imported } });
    return { imported };
  },

  addDiagnosis: async (actor: AuthUser, visitId: string, input: AddDiagnosisInput) => {
    const visit = await openVisit(visitId);
    let code: string | null = null;
    let title = input.title ?? "";
    if (input.code) {
      const entry = await clinicalRepository.findCode(input.code.toUpperCase());
      if (!entry || !entry.isActive) throw badRequest("INVALID_CODE", "Unknown diagnosis code");
      code = entry.code;
      title = entry.title;
    }
    const existing = await clinicalRepository.listDiagnoses(visitId);
    if (code && existing.some((d) => d.code === code)) throw conflict("DIAGNOSIS_EXISTS", "This diagnosis is already recorded for the visit");
    // The first diagnosis of a visit is its main one unless the doctor picks another later.
    const isPrimary = input.isPrimary || existing.length === 0;

    return prisma.$transaction(async (tx) => {
      if (isPrimary) await clinicalRepository.clearPrimary(visitId, tx);
      const diagnosis = await clinicalRepository.createDiagnosis(
        { visitId, patientId: visit.patientId, code, title, certainty: input.certainty, isPrimary, diagnosedBy: actor.id },
        tx,
      );
      await auditService.record(
        { action: "clinical.diagnosis.added", entityType: "diagnosis", entityId: diagnosis.id, patientId: visit.patientId, after: diagnosis },
        tx,
      );
      return { ...diagnosis, diagnosedByName: fullName(actor) };
    });
  },

  updateDiagnosis: async (id: string, input: UpdateDiagnosisInput) => {
    const before = await clinicalRepository.findDiagnosis(id);
    if (!before || before.removedAt) throw notFound("Diagnosis");
    await openVisit(before.visitId);
    return prisma.$transaction(async (tx) => {
      if (input.isPrimary) await clinicalRepository.clearPrimary(before.visitId, tx);
      const diagnosis = await clinicalRepository.updateDiagnosis(id, input, tx);
      await auditService.record(
        { action: "clinical.diagnosis.updated", entityType: "diagnosis", entityId: id, patientId: before.patientId, before, after: diagnosis },
        tx,
      );
      return diagnosis;
    });
  },

  // Entered in error: hidden from the chart but kept in the record.
  removeDiagnosis: async (actor: AuthUser, id: string) => {
    const before = await clinicalRepository.findDiagnosis(id);
    if (!before || before.removedAt) throw notFound("Diagnosis");
    await openVisit(before.visitId);
    await prisma.$transaction(async (tx) => {
      await clinicalRepository.updateDiagnosis(id, { removedAt: new Date(), removedBy: actor.id, isPrimary: false }, tx);
      await auditService.record(
        { action: "clinical.diagnosis.removed", entityType: "diagnosis", entityId: id, patientId: before.patientId, before },
        tx,
      );
    });
  },

  // ─── Test catalog ───

  // Tests with their prices, where each kind is done, and whether patients pay first.
  listTests: async (viewer: AuthUser, location: SessionLocation | undefined, category: OrderCategory | undefined, includeInactive: boolean) => {
    const facility = await facilityFor(location);
    const [tests, lab, imaging, payBefore] = await Promise.all([
      clinicalRepository.listTests(facility.id, category, includeInactive),
      clinicalRepository.performLocations(facility.id, PERFORM_SERVICES.laboratory),
      clinicalRepository.performLocations(facility.id, PERFORM_SERVICES.imaging),
      getOrderPayment(facility.id),
    ]);
    return { currency: facility.currency, tests: tests.map((t) => withPrice(viewer, t)), performLocations: { laboratory: lab, imaging }, payBefore };
  },

  // A test and its price (a billable service the cashier charges) are created together.
  createTest: async (actor: AuthUser, location: SessionLocation | undefined, input: CreateTestInput) => {
    if (!canManageCatalog(actor, input.category)) throw forbidden();
    guardPrice(actor, input.priceMinor);
    const facility = await facilityFor(location);
    const serviceCode = SERVICE_PREFIX[input.category] + input.code;
    if (
      (await clinicalRepository.existsTestCode(facility.id, input.code)) ||
      (await billingRepository.existsServiceCode(facility.id, serviceCode))
    ) {
      throw conflict("TEST_CODE_TAKEN", "A test with this code already exists");
    }
    const { priceMinor, parameters, ...data } = input;
    return prisma.$transaction(async (tx) => {
      const service = await billingRepository.createService(
        { facilityId: facility.id, code: serviceCode, name: input.name, category: input.category, priceMinor: priceMinor ?? 0 },
        tx,
      );
      const test = await clinicalRepository.createTest(
        {
          ...data,
          parameters: (input.category === "laboratory" ? parameters : []) as Prisma.InputJsonValue,
          facilityId: facility.id,
          billableServiceId: service.id,
        },
        tx,
      );
      await auditService.record({ action: "clinical.test.created", entityType: "orderable_test", entityId: test.id, after: test }, tx);
      return withPrice(actor, test);
    });
  },

  updateTest: async (actor: AuthUser, id: string, input: UpdateTestInput) => {
    const before = await clinicalRepository.findTest(id);
    if (!before) throw notFound("Test");
    if (!canManageCatalog(actor, before.category)) throw forbidden();
    guardPrice(actor, input.priceMinor);
    const { priceMinor, parameters, ...data } = input;
    return prisma.$transaction(async (tx) => {
      await clinicalRepository.updateTest(
        id,
        { ...data, ...(parameters && before.category === "laboratory" ? { parameters: parameters as Prisma.InputJsonValue } : {}) },
        tx,
      );
      // Price changes apply to new orders; tests already ordered keep their price.
      if (before.billableService && (priceMinor !== undefined || data.name || data.isActive !== undefined)) {
        await billingRepository.updateService(
          before.billableService.id,
          { ...(priceMinor !== undefined ? { priceMinor } : {}), ...(data.name ? { name: data.name } : {}), ...(data.isActive !== undefined ? { isActive: data.isActive } : {}) },
          tx,
        );
      }
      const after = (await clinicalRepository.findTest(id, tx))!;
      await auditService.record({ action: "clinical.test.updated", entityType: "orderable_test", entityId: id, before, after }, tx);
      return withPrice(actor, after);
    });
  },

  getOrderPayment: async (location: SessionLocation | undefined) => getOrderPayment((await facilityFor(location)).id),

  // Changes apply to new orders only.
  setOrderPayment: async (actor: AuthUser, location: SessionLocation | undefined, input: OrderPaymentInput) => {
    const facility = await facilityFor(location);
    const before = await getOrderPayment(facility.id);
    await prisma.$transaction(async (tx) => {
      await clinicalRepository.putSetting(orderPaymentKey(facility.id), input, actor.id, tx);
      await auditService.record({ action: "billing.order_payment.updated", entityType: "setting", entityId: orderPaymentKey(facility.id), before, after: input }, tx);
    });
    return input;
  },

  // ─── Orders ───

  // Orders tests: each test is charged at its price, and the patient joins the queue of the lab /
  // radiology where it is done. Cash patients may have to pay first (hospital setting); emergencies
  // and insurance / credit / free patients never wait for payment.
  placeOrder: async (actor: AuthUser, location: SessionLocation, visitId: string, input: PlaceOrderInput) => {
    const visit = await openVisit(visitId);
    if (visit.facilityId !== location.facility.id) throw forbidden("WRONG_FACILITY", "This visit is at another facility");

    const found = await clinicalRepository.findTests(input.testIds);
    const byId = new Map(found.map((t) => [t.id, t]));
    const tests = input.testIds.map((id) => byId.get(id));
    if (tests.some((t) => !t || t.facilityId !== visit.facilityId || !t.isActive)) {
      throw badRequest("INVALID_TEST", "Some tests are unknown or no longer offered");
    }
    const groups = new Map<OrderCategory, typeof found>();
    for (const t of tests as typeof found) groups.set(t.category, [...(groups.get(t.category) ?? []), t]);

    const places = new Map<OrderCategory, { id: string; name: string; service: (typeof PERFORM_SERVICES)[OrderCategory][number] }>();
    for (const category of groups.keys()) {
      const candidates = await clinicalRepository.performLocations(visit.facilityId, PERFORM_SERVICES[category]);
      const wanted = input.performLocations[category];
      const place = wanted ? candidates.find((c) => c.id === wanted) : candidates[0];
      if (!place) {
        throw badRequest(
          "NO_PERFORM_LOCATION",
          wanted
            ? "Choose a location that does these tests"
            : `No ${category === "laboratory" ? "laboratory" : "radiology / imaging"} location is set up. Ask the administrator to add one under Hospital & locations.`,
        );
      }
      places.set(category, { id: place.id, name: place.name, service: PERFORM_SERVICES[category].find((s) => place.services.includes(s))! });
    }

    const payment = await getOrderPayment(visit.facilityId);
    const queuePriority: TriageCategory | null =
      input.priority === "urgent" && priorityRank(visit.triageCategory) > priorityRank("urgent") ? "urgent" : visit.triageCategory;

    const orderId = await prisma.$transaction(async (tx) => {
      const order = await clinicalRepository.createOrder(
        {
          visitId,
          patientId: visit.patientId,
          orderedById: actor.id,
          locationId: location.id,
          priority: input.priority,
          clinicalNote: input.clinicalNote,
        },
        tx,
      );
      for (const [category, categoryTests] of groups) {
        const place = places.get(category)!;
        const payFirst = payment[category] && canHoldForPayment(visit);
        const names = categoryTests.map((t) => t.name).join(", ");
        // One queue step per place: tests ordered later are added to it.
        const open = await clinicalRepository.findOpenEntry(visitId, place.id, place.service, tx);
        const entryId = open
          ? (await clinicalRepository.updateEntryNote(open.id, open.note ? `${open.note}, ${names}` : names, tx)).id
          : (
              await registrationRepository.createEntry(
                {
                  visitId,
                  patientId: visit.patientId,
                  locationId: place.id,
                  service: place.service,
                  priority: queuePriority,
                  fromLocationId: location.id,
                  note: names,
                  createdBy: actor.id,
                },
                tx,
              )
            ).id;

        let hold = false;
        for (const test of categoryTests) {
          const item = await clinicalRepository.createItem(
            { orderId: order.id, visitId, patientId: visit.patientId, testId: test.id, category, performLocationId: place.id, queueEntryId: entryId },
            tx,
          );
          const price = test.billableService;
          if (!price || price.priceMinor === 0) continue;
          await billingRepository.createCharge(
            {
              visitId,
              patientId: visit.patientId,
              billableServiceId: price.id,
              description: test.name,
              quantity: 1,
              unitPriceMinor: price.priceMinor,
              amountMinor: price.priceMinor,
              currency: location.facility.currency,
              queueEntryId: payFirst ? entryId : null,
              orderItemId: item.id,
              createdBy: actor.id,
            },
            tx,
          );
          hold ||= payFirst;
        }
        if (hold) await registrationRepository.setAwaitingPayment([entryId], true, tx);
      }

      // The patient leaves the consultation room for the tests and comes back with the results.
      if (input.completeEntryId) await registrationService.complete(actor, location, input.completeEntryId, { endVisit: false }, tx);

      await auditService.record(
        {
          action: "clinical.order.created",
          entityType: "clinical_order",
          entityId: order.id,
          patientId: visit.patientId,
          metadata: { tests: (tests as typeof found).map((t) => t.code), priority: input.priority },
        },
        tx,
      );
      return order.id;
    });

    const orders = await clinicalRepository.listOrders(visitId);
    const order = orders.find((o) => o.id === orderId)!;
    const name = await namesById([order.orderedById]);
    return {
      ...order,
      orderedByName: name(order.orderedById),
      items: order.items.map((i) => toItemView(i, name, canSeeMoney(actor))),
      sentTo: [...places.values()].map((p) => p.name),
    };
  },
};
