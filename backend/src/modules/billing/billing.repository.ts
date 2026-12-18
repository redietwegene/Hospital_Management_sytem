import { DbClient, prisma } from "../../config/database.js";
import { LocationService, Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";

const chargeSelect = {
  id: true,
  visitId: true,
  description: true,
  quantity: true,
  unitPriceMinor: true,
  amountMinor: true,
  currency: true,
  status: true,
  queueEntryId: true,
  paymentId: true,
  refundId: true,
  invoiceId: true,
  payment: { select: { receiptNumber: true } },
  waivedReason: true,
  createdAt: true,
  settledAt: true,
  billableService: { select: { id: true, code: true, category: true } },
  queueEntry: { select: { id: true, service: true, location: { select: { id: true, name: true } } } },
} satisfies Prisma.ChargeSelect;

export const billingRepository = {
  // ─── Catalog ───

  defaultFacility: () => prisma.facility.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } }),
  findFacility: (id: string) => prisma.facility.findUnique({ where: { id } }),

  listServices: (facilityId: string, includeInactive: boolean) =>
    prisma.billableService.findMany({
      where: { facilityId, isActive: includeInactive ? undefined : true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
  findService: (id: string) => prisma.billableService.findUnique({ where: { id } }),
  existsServiceCode: async (facilityId: string, code: string, excludeId?: string) =>
    (await prisma.billableService.count({ where: { facilityId, code, id: excludeId ? { not: excludeId } : undefined } })) > 0,
  createService: (data: Prisma.BillableServiceUncheckedCreateInput, db: DbClient) => db.billableService.create({ data }),
  updateService: (id: string, data: Prisma.BillableServiceUncheckedUpdateInput, db: DbClient) =>
    db.billableService.update({ where: { id }, data }),

  listRules: (facilityId: string) =>
    prisma.chargeRule.findMany({
      where: { facilityId },
      include: {
        billableService: { select: { id: true, code: true, name: true, priceMinor: true, isActive: true } },
        location: { select: { id: true, name: true } },
      },
      orderBy: [{ service: "asc" }, { createdAt: "asc" }],
    }),
  findRule: (id: string) => prisma.chargeRule.findUnique({ where: { id } }),
  createRule: (data: Prisma.ChargeRuleUncheckedCreateInput, db: DbClient) => db.chargeRule.create({ data }),
  updateRule: (id: string, data: Prisma.ChargeRuleUncheckedUpdateInput, db: DbClient) => db.chargeRule.update({ where: { id }, data }),
  deleteRule: (id: string, db: DbClient) => db.chargeRule.delete({ where: { id } }),
  // Unpaid charges from a rule that are still holding a patient who hasn't been seen yet.
  heldChargesForRule: (
    rule: { facilityId: string; service: LocationService; locationId: string | null; billableServiceId: string },
    db: DbClient,
  ) =>
    db.charge.findMany({
      where: {
        status: "unpaid",
        billableServiceId: rule.billableServiceId,
        queueEntry: {
          service: rule.service,
          status: { in: ["waiting", "called"] },
          location: { facilityId: rule.facilityId },
          ...(rule.locationId ? { OR: [{ locationId: rule.locationId }, { location: { parentId: rule.locationId } }] } : {}),
        },
      },
      select: { id: true, queueEntryId: true },
    }),

  updateCharges: (ids: string[], data: Prisma.ChargeUncheckedUpdateManyInput, db: DbClient) =>
    db.charge.updateMany({ where: { id: { in: ids } }, data }),

  findLocation: (id: string) => prisma.location.findUnique({ where: { id }, select: { id: true, facilityId: true } }),

  // Active rules that could apply when a patient joins a queue for `service`.
  matchingRules: (facilityId: string, service: LocationService, db: DbClient) =>
    db.chargeRule.findMany({
      where: { facilityId, service, isActive: true, billableService: { isActive: true } },
      include: { billableService: true },
      orderBy: { createdAt: "asc" },
    }),

  // ─── Charges and payments ───

  visitHasCharge: async (visitId: string, billableServiceId: string, db: DbClient) =>
    (await db.charge.count({ where: { visitId, billableServiceId, status: { not: "cancelled" } } })) > 0,

  createCharge: (data: Prisma.ChargeUncheckedCreateInput, db: DbClient) => db.charge.create({ data }),

  findVisit: (id: string) =>
    prisma.visit.findUnique({
      where: { id },
      select: {
        id: true,
        patientId: true,
        facilityId: true,
        status: true,
        type: true,
        paymentMode: true,
        startedAt: true,
        facility: { select: { name: true, currency: true } },
        patient: { select: patientSummarySelect },
      },
    }),

  updateVisitPaymentMode: (id: string, paymentMode: Prisma.VisitUncheckedUpdateInput["paymentMode"], db: DbClient) =>
    db.visit.update({ where: { id }, data: { paymentMode } }),

  findCharges: (ids: string[], db: DbClient = prisma) => db.charge.findMany({ where: { id: { in: ids } }, select: chargeSelect }),

  visitCharges: (visitId: string) =>
    prisma.charge.findMany({ where: { visitId }, select: chargeSelect, orderBy: { createdAt: "asc" } }),

  // Settles charges only if they are still unpaid; returns how many were updated.
  settleCharges: async (ids: string[], data: Prisma.ChargeUncheckedUpdateManyInput, db: DbClient) =>
    (await db.charge.updateMany({ where: { id: { in: ids }, status: "unpaid" }, data })).count,

  // Queue steps whose pay-before charges are all settled.
  // A lab / imaging test is held through its own charge, so the link has to go as well.
  detachHeldCharges: (visitId: string, db: DbClient) =>
    db.charge.updateMany({ where: { visitId, status: "unpaid", queueEntryId: { not: null } }, data: { queueEntryId: null } }),

  releasableEntries: async (entryIds: string[], db: DbClient) => {
    if (entryIds.length === 0) return [];
    const stillHeld = await db.charge.findMany({
      where: { queueEntryId: { in: entryIds }, status: "unpaid" },
      select: { queueEntryId: true },
    });
    const held = new Set(stillHeld.map((c) => c.queueEntryId));
    return entryIds.filter((id) => !held.has(id));
  },

  createPayment: (data: Prisma.PaymentUncheckedCreateInput, db: DbClient) => db.payment.create({ data }),

  findPayment: (id: string) =>
    prisma.payment.findUnique({
      where: { id },
      include: {
        charges: { select: { id: true, description: true, quantity: true, unitPriceMinor: true, amountMinor: true } },
        visit: { select: { facility: { select: { name: true, phone: true, addressLine1: true, city: true } }, patient: { select: patientSummarySelect } } },
      },
    }),

  recentPayments: (receivedBy: string | undefined, take: number) =>
    prisma.payment.findMany({
      where: { receivedBy },
      orderBy: { receivedAt: "desc" },
      take,
      include: { visit: { select: { patient: { select: patientSummarySelect } } } },
    }),

  findUserName: (id: string) => prisma.user.findUnique({ where: { id }, select: { givenName: true, familyName: true } }),

  // Cash visits (open or closed) that still have unpaid charges, oldest first.
  unpaidVisits: (facilityId: string | undefined, search: Prisma.PatientWhereInput | undefined) =>
    prisma.visit.findMany({
      where: {
        facilityId,
        paymentMode: "cash",
        charges: { some: { status: "unpaid" } },
        patient: search,
      },
      select: {
        id: true,
        type: true,
        status: true,
        startedAt: true,
        patient: { select: patientSummarySelect },
        charges: { where: { status: "unpaid" }, select: chargeSelect, orderBy: { createdAt: "asc" } },
      },
      take: 100,
    }),
};
