import { DbClient, prisma } from "../../config/database.js";
import { LocationService, PaymentMode, TriageCategory, VisitType } from "../../generated/prisma/client.js";
import { digitsOnly } from "../../utils/age.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { nextFormattedNumber } from "../../utils/sequences.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { toPatientSummary } from "../patients/patients.types.js";
import { registrationRepository } from "../registration/registration.repository.js";
import { SessionLocation } from "../settings/settings.types.js";
import { billingRepository } from "./billing.repository.js";
import { invoicesService } from "./invoices.service.js";
import { canHoldForPayment } from "./payment-hold.js";
import {
  CreateRuleInput,
  CreateServiceInput,
  PaymentInput,
  UpdateRuleInput,
  UpdateServiceInput,
} from "./billing.validation.js";

// The facility to work in: the one given, else the user's current one, else the first active one.
const resolveFacility = async (facilityId: string | undefined, location: SessionLocation | undefined) => {
  const facility = facilityId
    ? await billingRepository.findFacility(facilityId)
    : location
      ? await billingRepository.findFacility(location.facility.id)
      : await billingRepository.defaultFacility();
  if (!facility) throw badRequest("INVALID_FACILITY", "Facility not found");
  return facility;
};

// Queue steps whose pay-before charges are now all settled become callable again.
const releaseEntries = async (entryIds: (string | null)[], db: DbClient) => {
  const ids = [...new Set(entryIds.filter((id): id is string => !!id))];
  const release = await billingRepository.releasableEntries(ids, db);
  if (release.length > 0) await registrationRepository.setAwaitingPayment(release, false, db);
};

// When a rule stops applying, patients it is still holding are let through:
//  • rule removed or switched off → their unpaid fee from it is cancelled (the hospital no longer charges it);
//  • "must pay first" switched off → the fee stays on the bill, to pay later.
const releaseRuleHolds = async (
  rule: { facilityId: string; service: LocationService; locationId: string | null; billableServiceId: string },
  mode: "cancel" | "pay_later",
  actorId: string,
  db: DbClient,
) => {
  const held = await billingRepository.heldChargesForRule(rule, db);
  if (held.length === 0) return 0;
  const ids = held.map((c) => c.id);
  await billingRepository.updateCharges(
    ids,
    mode === "cancel"
      ? { status: "cancelled", queueEntryId: null, settledAt: new Date(), settledBy: actorId }
      : { queueEntryId: null },
    db,
  );
  await releaseEntries(
    held.map((c) => c.queueEntryId),
    db,
  );
  return held.length;
};

export interface ChargeContext {
  visit: {
    id: string;
    patientId: string;
    facilityId: string;
    type: VisitType;
    paymentMode: PaymentMode;
    triageCategory: TriageCategory | null;
  };
  entry: { id: string; locationId: string; service: LocationService };
  // The entry's location and the groups above it, nearest first.
  locationChain: string[];
  currency: string;
  actorId: string;
}

export const billingService = {
  // Called whenever a patient joins a queue. Adds the charges the hospital's rules ask for and,
  // for pay-before rules, holds the step until paid. Emergencies and non-cash patients are never
  // held: they are treated first and settle later.
  // Who may be held is decided in payment-hold.ts.
  applyChargeRules: async (ctx: ChargeContext, db: DbClient) => {
    const rules = await billingRepository.matchingRules(ctx.visit.facilityId, ctx.entry.service, db);
    // The most specific rules win: those for this room, else its group…, else hospital-wide ones.
    const level = ctx.locationChain.find((id) => rules.some((r) => r.locationId === id)) ?? null;
    const applicable = rules.filter((r) => r.locationId === level);

    let hold = false;
    const created = [];
    for (const rule of applicable) {
      const service = rule.billableService;
      if (service.priceMinor === 0) continue;
      if (rule.oncePerVisit && (await billingRepository.visitHasCharge(ctx.visit.id, service.id, db))) continue;

      const holds = rule.payBefore && canHoldForPayment(ctx.visit);
      created.push(
        await billingRepository.createCharge(
          {
            visitId: ctx.visit.id,
            patientId: ctx.visit.patientId,
            billableServiceId: service.id,
            description: service.name,
            quantity: 1,
            unitPriceMinor: service.priceMinor,
            amountMinor: service.priceMinor,
            currency: ctx.currency,
            queueEntryId: holds ? ctx.entry.id : null,
            createdBy: ctx.actorId,
          },
          db,
        ),
      );
      hold ||= holds;
    }
    if (hold) await registrationRepository.setAwaitingPayment([ctx.entry.id], true, db);
    return { charges: created, awaitingPayment: hold };
  },

  // ─── Catalog ───

  listServices: async (facilityId: string | undefined, location: SessionLocation | undefined, includeInactive: boolean) => {
    const facility = await resolveFacility(facilityId, location);
    return { currency: facility.currency, services: await billingRepository.listServices(facility.id, includeInactive) };
  },

  createService: async (location: SessionLocation | undefined, input: CreateServiceInput) => {
    const facility = await resolveFacility(input.facilityId, location);
    if (await billingRepository.existsServiceCode(facility.id, input.code)) {
      throw conflict("SERVICE_CODE_TAKEN", "A billable service with this code already exists");
    }
    const { facilityId: _f, ...data } = input;
    return prisma.$transaction(async (tx) => {
      const service = await billingRepository.createService({ ...data, facilityId: facility.id }, tx);
      await auditService.record({ action: "billing.service.created", entityType: "billable_service", entityId: service.id, after: service }, tx);
      return service;
    });
  },

  // Price changes apply to new charges only; existing charges keep the price they were created with.
  updateService: async (id: string, input: UpdateServiceInput) => {
    const before = await billingRepository.findService(id);
    if (!before) throw notFound("Billable service");
    if (input.code && (await billingRepository.existsServiceCode(before.facilityId, input.code, id))) {
      throw conflict("SERVICE_CODE_TAKEN", "A billable service with this code already exists");
    }
    return prisma.$transaction(async (tx) => {
      const service = await billingRepository.updateService(id, input, tx);
      await auditService.record(
        { action: "billing.service.updated", entityType: "billable_service", entityId: id, before, after: service },
        tx,
      );
      return service;
    });
  },

  listRules: async (facilityId: string | undefined, location: SessionLocation | undefined) => {
    const facility = await resolveFacility(facilityId, location);
    return billingRepository.listRules(facility.id);
  },

  createRule: async (location: SessionLocation | undefined, input: CreateRuleInput) => {
    const facility = await resolveFacility(input.facilityId, location);
    const service = await billingRepository.findService(input.billableServiceId);
    if (!service || service.facilityId !== facility.id) throw badRequest("INVALID_SERVICE", "Unknown billable service");
    if (input.locationId) {
      const target = await billingRepository.findLocation(input.locationId);
      if (!target || target.facilityId !== facility.id) throw badRequest("INVALID_LOCATION", "Unknown location");
    }
    const { facilityId: _f, ...data } = input;
    return prisma.$transaction(async (tx) => {
      const rule = await billingRepository.createRule({ ...data, locationId: data.locationId ?? null, facilityId: facility.id }, tx);
      await auditService.record({ action: "billing.rule.created", entityType: "charge_rule", entityId: rule.id, after: rule }, tx);
      return rule;
    });
  },

  updateRule: async (actor: AuthUser, id: string, input: UpdateRuleInput) => {
    const before = await billingRepository.findRule(id);
    if (!before) throw notFound("Charge rule");
    return prisma.$transaction(async (tx) => {
      const rule = await billingRepository.updateRule(id, input, tx);
      let released = 0;
      if (before.isActive && input.isActive === false) released = await releaseRuleHolds(before, "cancel", actor.id, tx);
      else if (before.payBefore && input.payBefore === false) released = await releaseRuleHolds(before, "pay_later", actor.id, tx);
      await auditService.record(
        { action: "billing.rule.updated", entityType: "charge_rule", entityId: id, before, after: rule, metadata: { releasedPatients: released } },
        tx,
      );
      return { ...rule, releasedPatients: released };
    });
  },

  deleteRule: async (actor: AuthUser, id: string) => {
    const before = await billingRepository.findRule(id);
    if (!before) throw notFound("Charge rule");
    return prisma.$transaction(async (tx) => {
      const released = await releaseRuleHolds(before, "cancel", actor.id, tx);
      await billingRepository.deleteRule(id, tx);
      await auditService.record(
        { action: "billing.rule.deleted", entityType: "charge_rule", entityId: id, before, metadata: { releasedPatients: released } },
        tx,
      );
      return { releasedPatients: released };
    });
  },

  defaultFacilityId: async () => {
    const facility = await billingRepository.defaultFacility();
    if (!facility) throw badRequest("INVALID_FACILITY", "Facility not found");
    return facility.id;
  },

  // ─── Cashier ───

  // Cash patients with something to pay, oldest first, optionally filtered by name/phone/MRN.
  unpaid: async (location: SessionLocation | undefined, q?: string) => {
    const digits = q ? digitsOnly(q) : "";
    const words = q?.split(/\s+/).filter(Boolean) ?? [];
    const search = q
      ? {
          OR: [
            { mrn: { equals: q, mode: "insensitive" as const } },
            ...(digits.length >= 4 ? [{ phoneDigits: { contains: digits } }] : []),
            {
              AND: words.map((w) => ({
                OR: [
                  { givenName: { contains: w, mode: "insensitive" as const } },
                  { middleName: { contains: w, mode: "insensitive" as const } },
                  { familyName: { contains: w, mode: "insensitive" as const } },
                ],
              })),
            },
          ],
        }
      : undefined;
    const visits = await billingRepository.unpaidVisits(location?.facility.id, search);
    return visits
      .map((v) => ({
        ...v,
        patient: toPatientSummary(v.patient),
        totalMinor: v.charges.reduce((sum, c) => sum + c.amountMinor, 0),
        currency: v.charges[0]?.currency ?? location?.facility.currency ?? "",
        // Patients held somewhere until they pay.
        holding: v.charges.some((c) => c.queueEntryId),
        since: v.charges[0]?.createdAt ?? v.startedAt,
      }))
      .sort((a, b) => a.since.getTime() - b.since.getTime());
  },

  visitBill: async (visitId: string) => {
    const visit = await billingRepository.findVisit(visitId);
    if (!visit) throw notFound("Visit");
    const charges = await billingRepository.visitCharges(visitId);
    const sum = (status: string) => charges.filter((c) => c.status === status).reduce((s, c) => s + c.amountMinor, 0);
    return {
      visit: { ...visit, patient: toPatientSummary(visit.patient) },
      charges,
      currency: visit.facility.currency,
      totals: { unpaidMinor: sum("unpaid"), paidMinor: sum("paid"), waivedMinor: sum("waived"), refundedMinor: sum("refunded") },
      ...(await invoicesService.forVisit(visitId)),
    };
  },

  // Pays the chosen charges in full and releases any queue steps that were waiting for them.
  takePayment: async (actor: AuthUser, location: SessionLocation | undefined, input: PaymentInput) => {
    const visit = await billingRepository.findVisit(input.visitId);
    if (!visit) throw notFound("Visit");
    const charges = await billingRepository.findCharges(input.chargeIds);
    if (charges.length !== new Set(input.chargeIds).size || charges.some((c) => c.visitId !== visit.id)) {
      throw badRequest("INVALID_CHARGES", "Some items don't belong to this visit");
    }
    if (charges.some((c) => c.status !== "unpaid")) {
      throw conflict("CHARGE_NOT_PAYABLE", "Some items were already paid or waived. Refresh and try again.");
    }
    const total = charges.reduce((sum, c) => sum + c.amountMinor, 0);
    if (input.tenderedMinor !== undefined && input.tenderedMinor < total) {
      throw badRequest("INSUFFICIENT_AMOUNT", "The amount given is less than the total");
    }

    const payment = await prisma.$transaction(async (tx) => {
      const receiptNumber = await nextFormattedNumber(tx, "receipt");
      const created = await billingRepository.createPayment(
        {
          receiptNumber,
          visitId: visit.id,
          patientId: visit.patientId,
          amountMinor: total,
          currency: visit.facility.currency,
          method: input.method,
          reference: input.reference,
          tenderedMinor: input.tenderedMinor ?? null,
          receivedBy: actor.id,
          locationId: location?.id ?? null,
        },
        tx,
      );
      const settled = await billingRepository.settleCharges(
        input.chargeIds,
        { status: "paid", paymentId: created.id, settledAt: new Date(), settledBy: actor.id },
        tx,
      );
      // Someone else paid or waived one of them at the same moment: undo everything.
      if (settled !== charges.length) throw conflict("CHARGE_NOT_PAYABLE", "Some items were just paid by someone else. Refresh and try again.");
      await releaseEntries(charges.map((c) => c.queueEntryId), tx);
      await auditService.record(
        {
          action: "billing.payment.received",
          entityType: "payment",
          entityId: created.id,
          patientId: visit.patientId,
          metadata: { receiptNumber, amountMinor: total, currency: visit.facility.currency, method: input.method },
        },
        tx,
      );
      return created;
    });
    return billingService.getReceipt(payment.id);
  },

  getReceipt: async (paymentId: string) => {
    const payment = await billingRepository.findPayment(paymentId);
    if (!payment) throw notFound("Payment");
    const cashier = payment.receivedBy ? await billingRepository.findUserName(payment.receivedBy) : null;
    return {
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      receivedAt: payment.receivedAt,
      method: payment.method,
      reference: payment.reference,
      amountMinor: payment.amountMinor,
      tenderedMinor: payment.tenderedMinor,
      changeMinor: payment.tenderedMinor != null ? payment.tenderedMinor - payment.amountMinor : null,
      currency: payment.currency,
      items: payment.charges,
      facility: payment.visit.facility,
      patient: toPatientSummary(payment.visit.patient),
      cashier: cashier ? `${cashier.givenName} ${cashier.familyName}` : null,
    };
  },

  recentPayments: async (actor: AuthUser, mine: boolean) =>
    (await billingRepository.recentPayments(mine ? actor.id : undefined, 50)).map(({ visit, ...p }) => ({
      ...p,
      patient: toPatientSummary(visit.patient),
    })),

  // Forgives a charge (e.g. poor patient, staff), releasing the step it was holding.
  waive: async (chargeId: string, actor: AuthUser, reason: string) => {
    const [charge] = await billingRepository.findCharges([chargeId]);
    if (!charge) throw notFound("Charge");
    if (charge.status !== "unpaid") throw conflict("CHARGE_NOT_PAYABLE", "Only unpaid items can be waived");
    await prisma.$transaction(async (tx) => {
      const settled = await billingRepository.settleCharges(
        [chargeId],
        { status: "waived", waivedReason: reason, settledAt: new Date(), settledBy: actor.id },
        tx,
      );
      if (settled !== 1) throw conflict("CHARGE_NOT_PAYABLE", "This item was just settled by someone else");
      await releaseEntries([charge.queueEntryId], tx);
      await auditService.record(
        { action: "billing.charge.waived", entityType: "charge", entityId: chargeId, metadata: { reason, amountMinor: charge.amountMinor } },
        tx,
      );
    });
    return (await billingRepository.findCharges([chargeId]))[0];
  },

  // Insurance / credit / free patients are billed later: nothing holds them in queues.
  // Stops holding every step of a visit, tests included: the fees stay unpaid on the bill, but nothing
  // waits for them any more. Returns whether anything was being held.
  releaseVisitHolds: async (visitId: string, db: DbClient): Promise<boolean> => {
    const entries = await registrationRepository.releaseVisitHolds(visitId, db);
    const fees = await billingRepository.detachHeldCharges(visitId, db);
    return entries.count + fees.count > 0;
  },

  setPaymentMode: async (visitId: string, paymentMode: PaymentMode) => {
    const visit = await billingRepository.findVisit(visitId);
    if (!visit) throw notFound("Visit");
    await prisma.$transaction(async (tx) => {
      await billingRepository.updateVisitPaymentMode(visitId, paymentMode, tx);
      if (paymentMode !== "cash") await billingService.releaseVisitHolds(visitId, tx);
      await auditService.record(
        { action: "visit.payment_mode.changed", entityType: "visit", entityId: visitId, patientId: visit.patientId, before: { paymentMode: visit.paymentMode }, after: { paymentMode } },
        tx,
      );
    });
    return billingService.visitBill(visitId);
  },
};
