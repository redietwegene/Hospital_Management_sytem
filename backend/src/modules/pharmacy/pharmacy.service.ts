import { prisma } from "../../config/database.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { canSeeMoney } from "../billing/billing.access.js";
import { pharmacyRepository } from "./pharmacy.repository.js";
import {
  AddInventoryInput,
  AdministerMedicationInput,
  CreateMedicationOrderInput,
  DispenseMedicationInput,
} from "./pharmacy.validation.js";

// Doses per day for the frequencies that have a fixed schedule. Anything else (PRN, STAT, "as
// directed"…) is given when needed, so no doses are scheduled for it.
const DOSES_PER_DAY: Record<string, number> = {
  OD: 1,
  QD: 1,
  DAILY: 1,
  Q24H: 1,
  BID: 2,
  Q12H: 2,
  TID: 3,
  Q8H: 3,
  QID: 4,
  Q6H: 4,
  Q4H: 6,
};

const HOUR = 60 * 60 * 1000;

// Dose times from the next full hour onwards, evenly spaced, for the length of the course.
export const doseSchedule = (frequency: string, durationDays: number, from = new Date()) => {
  const perDay = DOSES_PER_DAY[frequency.trim().toUpperCase()];
  if (!perDay) return [];
  const first = Math.ceil(from.getTime() / HOUR) * HOUR;
  const interval = (24 / perDay) * HOUR;
  return Array.from({ length: perDay * durationDays }, (_, i) => new Date(first + i * interval));
};

// The unit cost is what the hospital paid: only staff with a billing privilege see it.
const hideCost = <T extends { unitCostMinor: number | null }>(item: T, actor: AuthUser): T =>
  canSeeMoney(actor) ? item : { ...item, unitCostMinor: null };

export const pharmacyService = {
  getMedications: () => pharmacyRepository.findMedications(),

  // The pharmacy's queue, with who prescribed each order and how much has been handed out so far.
  getPendingOrders: async (location: SessionLocation) => {
    const orders = await pharmacyRepository.findPendingOrders(location.facility.id);
    const prescriberIds = [...new Set(orders.flatMap((o) => (o.prescribedBy ? [o.prescribedBy] : [])))];
    const prescribers = new Map((await pharmacyRepository.findStaffNames(prescriberIds)).map((u) => [u.id, u]));
    return orders.map(({ dispenses, ...order }) => ({
      ...order,
      prescriber: order.prescribedBy ? (prescribers.get(order.prescribedBy) ?? null) : null,
      dispensedQuantity: dispenses.reduce((sum, d) => sum + d.quantity, 0),
    }));
  },

  getOrdersByVisit: (visitId: string) => pharmacyRepository.findOrdersByVisit(visitId),
  getOrdersByPatient: (patientId: string) => pharmacyRepository.findOrdersByPatient(patientId),

  createOrder: (actor: AuthUser, input: CreateMedicationOrderInput) =>
    prisma.$transaction(async (tx) => {
      const visit = await pharmacyRepository.findVisit(input.visitId, tx);
      if (!visit) throw notFound("Visit");
      if (visit.status !== "active") throw conflict("VISIT_NOT_ACTIVE", "This visit has ended");
      const medication = await pharmacyRepository.findMedication(input.medicationId, tx);
      if (!medication?.isActive) throw badRequest("INVALID_MEDICATION", "Medication not found or no longer in use");

      const order = await pharmacyRepository.createOrder(
        {
          visitId: visit.id,
          patientId: visit.patientId,
          medicationId: medication.id,
          dosage: input.dosage,
          route: input.route,
          frequency: input.frequency,
          durationDays: input.durationDays,
          instructions: input.instructions,
          prescribedBy: actor.id,
        },
        tx,
      );

      const doses = input.durationDays ? doseSchedule(input.frequency, input.durationDays) : [];
      if (doses.length > 0) {
        await pharmacyRepository.createAdministrations(
          doses.map((scheduledTime) => ({ orderId: order.id, scheduledTime })),
          tx,
        );
      }

      await auditService.record(
        {
          action: "pharmacy.order.created",
          entityType: "medication_order",
          entityId: order.id,
          patientId: visit.patientId,
          after: order,
          metadata: { scheduledDoses: doses.length },
        },
        tx,
      );
      return order;
    }),

  administer: (actor: AuthUser, input: AdministerMedicationInput) =>
    prisma.$transaction(async (tx) => {
      const order = await pharmacyRepository.findOrder(input.orderId, tx);
      if (!order) throw notFound("Medication order");
      if (order.status !== "active") throw conflict("ORDER_NOT_ACTIVE", "This medication order is no longer active");

      const recorded = {
        status: input.status,
        administeredAt: new Date(),
        administeredBy: actor.id,
        notes: input.notes,
      };
      const existing = await pharmacyRepository.findAdministration(order.id, input.scheduledTime, tx);
      const administration = existing
        ? await pharmacyRepository.updateAdministration(existing.id, recorded, tx)
        : await pharmacyRepository.createAdministration({ orderId: order.id, scheduledTime: input.scheduledTime, ...recorded }, tx);

      await auditService.record(
        {
          action: `pharmacy.administration.${input.status}`,
          entityType: "medication_administration",
          entityId: administration.id,
          patientId: order.patientId,
          before: existing,
          after: administration,
        },
        tx,
      );
      return administration;
    }),

  getInventory: async (actor: AuthUser, location: SessionLocation) =>
    (await pharmacyRepository.findInventory(location.facility.id)).map((item) => hideCost(item, actor)),

  addInventory: (actor: AuthUser, location: SessionLocation, input: AddInventoryInput) =>
    prisma.$transaction(async (tx) => {
      const medication = await pharmacyRepository.findMedication(input.medicationId, tx);
      if (!medication) throw badRequest("INVALID_MEDICATION", "Medication not found");

      const item = await pharmacyRepository.receiveStock(
        { facilityId: location.facility.id, medicationId: medication.id, batchNumber: input.batchNumber },
        { expiryDate: input.expiryDate, quantity: input.quantity, unitCostMinor: input.unitCostMinor },
        tx,
      );
      await auditService.record(
        {
          action: "pharmacy.inventory.received",
          entityType: "medication_inventory",
          entityId: item.id,
          metadata: { batchNumber: input.batchNumber, quantity: input.quantity },
        },
        tx,
      );
      return hideCost(item, actor);
    }),

  getDispenses: (location: SessionLocation) => pharmacyRepository.findDispenses(location.facility.id),

  dispenseMedication: (actor: AuthUser, location: SessionLocation, input: DispenseMedicationInput) =>
    prisma.$transaction(async (tx) => {
      if (input.orderId) {
        const order = await pharmacyRepository.findOrder(input.orderId, tx);
        if (!order) throw notFound("Medication order");
        if (order.patientId !== input.patientId || order.medicationId !== input.medicationId) {
          throw badRequest("ORDER_MISMATCH", "The prescription is for a different patient or medication");
        }
        if (order.status !== "active") throw conflict("ORDER_NOT_ACTIVE", "This prescription is no longer active");
      }

      const batches = await pharmacyRepository.lockDispensableBatches(location.facility.id, input.medicationId, tx);
      const available = batches.reduce((sum, b) => sum + b.quantity, 0);
      if (available < input.quantity) {
        throw badRequest("INSUFFICIENT_STOCK", `Only ${available} unexpired units are in stock`);
      }

      let remaining = input.quantity;
      const taken: { batchId: string; quantity: number }[] = [];
      for (const batch of batches) {
        if (remaining === 0) break;
        const take = Math.min(batch.quantity, remaining);
        await pharmacyRepository.decrementStock(batch.id, take, tx);
        taken.push({ batchId: batch.id, quantity: take });
        remaining -= take;
      }

      const dispense = await pharmacyRepository.createDispense(
        {
          orderId: input.orderId,
          patientId: input.patientId,
          medicationId: input.medicationId,
          quantity: input.quantity,
          dispensedById: actor.id,
          facilityId: location.facility.id,
        },
        tx,
      );

      if (input.orderId && input.completeOrder) {
        await pharmacyRepository.updateOrderStatus(input.orderId, "completed", tx);
      }

      await auditService.record(
        {
          action: "pharmacy.dispensed",
          entityType: "medication_dispense",
          entityId: dispense.id,
          patientId: input.patientId,
          metadata: { quantity: input.quantity, batches: taken, orderCompleted: Boolean(input.orderId && input.completeOrder) },
        },
        tx,
      );
      return dispense;
    }),
};
