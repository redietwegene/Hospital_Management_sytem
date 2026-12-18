import { DbClient, prisma } from "../../config/database.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/errors.js";
import { nextFormattedNumber } from "../../utils/sequences.js";
import { startOfTodayIn } from "../../utils/time-zone.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { canSeeMoney } from "../billing/billing.access.js";
import { pharmacyRepository } from "../pharmacy/pharmacy.repository.js";
import { inventoryRepository } from "./inventory.repository.js";
import {
  AdjustStockInput,
  CreatePurchaseOrderInput,
  ListPurchaseOrdersQuery,
  MovementsQuery,
  ReceivePurchaseOrderInput,
  SupplierInput,
  UpdatePurchaseOrderInput,
  UpdateSupplierInput,
} from "./inventory.validation.js";

// Purchase prices are money: billing staff only, both to see and to enter.
const guardCost = (actor: AuthUser, costs: (number | null | undefined)[]) => {
  if (!canSeeMoney(actor) && costs.some((c) => c != null)) throw forbidden("COST_NOT_ALLOWED", "Only billing staff can enter purchase prices");
};

type PurchaseOrderRow = NonNullable<Awaited<ReturnType<typeof inventoryRepository.findPurchaseOrder>>>;
const presentOrder = (actor: AuthUser, po: PurchaseOrderRow) => {
  const money = canSeeMoney(actor);
  const lines = po.lines.map((l) => ({ ...l, unitCostMinor: money ? l.unitCostMinor : null, remaining: l.quantityOrdered - l.quantityReceived }));
  return {
    ...po,
    lines,
    totalCostMinor: money && lines.every((l) => l.unitCostMinor != null) ? lines.reduce((s, l) => s + l.unitCostMinor! * l.quantityOrdered, 0) : null,
  };
};

const findOwnOrder = async (id: string, location: SessionLocation, db: DbClient = prisma) => {
  const po = await inventoryRepository.findPurchaseOrder(id, db);
  if (!po || po.facilityId !== location.facility.id) throw notFound("Purchase order");
  return po;
};

const checkLines = async (lines: CreatePurchaseOrderInput["lines"], db: DbClient) => {
  const ids = lines.map((l) => l.medicationId);
  if ((await inventoryRepository.activeMedications(ids, db)).length !== new Set(ids).size) {
    throw badRequest("INVALID_MEDICATION", "Some medicines are unknown or no longer in use");
  }
};

const checkSupplier = async (id: string, db: DbClient) => {
  const supplier = await inventoryRepository.findSupplier(id, db);
  if (!supplier?.isActive) throw badRequest("INVALID_SUPPLIER", "Supplier not found or no longer used");
};

const transition = async (actor: AuthUser, location: SessionLocation, id: string, from: string[], data: Parameters<typeof inventoryRepository.updatePurchaseOrder>[1], action: string, reason?: string) =>
  prisma.$transaction(async (tx) => {
    await inventoryRepository.lockPurchaseOrder(id, tx);
    const po = await findOwnOrder(id, location, tx);
    if (!from.includes(po.status)) throw conflict("INVALID_STATUS_CHANGE", `This purchase order is ${po.status.replace("_", " ")}`);
    if (action === "inventory.po.ordered" && po.lines.length === 0) throw badRequest("EMPTY_ORDER", "Add at least one medicine first");
    await inventoryRepository.updatePurchaseOrder(id, data, tx);
    await auditService.record({ action, entityType: "purchase_order", entityId: id, before: { status: po.status }, metadata: { poNumber: po.poNumber, reason } }, tx);
    return presentOrder(actor, (await inventoryRepository.findPurchaseOrder(id, tx))!);
  });

export const inventoryService = {
  // ─── Stock overview ───

  // Per medicine at this facility: usable and expired units, batches, what is on order, and whether
  // it is below its reorder level. Out of stock and low first.
  stock: async (actor: AuthUser, location: SessionLocation) => {
    const today = startOfTodayIn(location.facility.timeZone);
    const [medications, onOrder] = await Promise.all([
      inventoryRepository.medicationsWithStock(location.facility.id),
      inventoryRepository.onOrder(location.facility.id),
    ]);
    const ordered = new Map<string, number>();
    for (const l of onOrder) ordered.set(l.medicationId, (ordered.get(l.medicationId) ?? 0) + l.quantityOrdered - l.quantityReceived);
    const money = canSeeMoney(actor);
    const rank = { out: 0, low: 1, ok: 2 } as const;
    return medications
      .map(({ inventory, ...m }) => {
        const batches = inventory
          .filter((b) => b.quantity > 0)
          .map((b) => ({ id: b.id, batchNumber: b.batchNumber, expiryDate: b.expiryDate, quantity: b.quantity, expired: b.expiryDate < today, unitCostMinor: money ? b.unitCostMinor : null }));
        const usable = batches.filter((b) => !b.expired).reduce((s, b) => s + b.quantity, 0);
        const expired = batches.filter((b) => b.expired).reduce((s, b) => s + b.quantity, 0);
        const level: keyof typeof rank = usable === 0 ? "out" : m.reorderLevel != null && usable < m.reorderLevel ? "low" : "ok";
        return { ...m, usable, expired, onOrder: ordered.get(m.id) ?? 0, level, batches };
      })
      .sort((a, b) => rank[a.level] - rank[b.level] || a.name.localeCompare(b.name));
  },

  // Corrects the quantity of one batch to what is really on the shelf, with a reason.
  adjust: (actor: AuthUser, location: SessionLocation, inventoryId: string, input: AdjustStockInput) =>
    prisma.$transaction(async (tx) => {
      const batch = await inventoryRepository.lockBatch(inventoryId, tx);
      if (!batch || batch.facility_id !== location.facility.id) throw notFound("Stock batch");
      const change = input.newQuantity - batch.quantity;
      if (change === 0) throw badRequest("NO_CHANGE", `The shelf already shows ${batch.quantity}`);
      await inventoryRepository.setBatchQuantity(inventoryId, input.newQuantity, tx);
      const movement = await inventoryRepository.recordMovement(
        {
          facilityId: batch.facility_id,
          medicationId: batch.medication_id,
          inventoryId,
          type: "adjusted",
          quantity: change,
          balanceAfter: input.newQuantity,
          reason: input.reason,
          note: input.note ?? null,
          createdBy: actor.id,
        },
        tx,
      );
      await auditService.record(
        { action: "inventory.stock.adjusted", entityType: "medication_inventory", entityId: inventoryId, before: { quantity: batch.quantity }, after: { quantity: input.newQuantity }, metadata: { reason: input.reason, note: input.note } },
        tx,
      );
      return movement;
    }),

  movements: async (location: SessionLocation, query: MovementsQuery) => {
    const rows = await inventoryRepository.movements(location.facility.id, query.medicationId, query.limit);
    const names = new Map((await inventoryRepository.userNames([...new Set(rows.flatMap((r) => (r.createdBy ? [r.createdBy] : [])))])).map((u) => [u.id, `${u.givenName} ${u.familyName}`]));
    return rows.map(({ purchaseOrderLine, ...r }) => ({ ...r, purchaseOrder: purchaseOrderLine?.purchaseOrder ?? null, byName: r.createdBy ? (names.get(r.createdBy) ?? null) : null }));
  },

  // ─── Suppliers ───

  suppliers: (includeInactive: boolean) => inventoryRepository.suppliers(includeInactive),

  createSupplier: (input: SupplierInput) =>
    prisma.$transaction(async (tx) => {
      if (await inventoryRepository.findSupplierByName(input.name, tx)) throw conflict("SUPPLIER_EXISTS", `There is already a supplier called ${input.name}`);
      const supplier = await inventoryRepository.createSupplier(input, tx);
      await auditService.record({ action: "inventory.supplier.created", entityType: "supplier", entityId: supplier.id, after: supplier }, tx);
      return supplier;
    }),

  updateSupplier: (id: string, input: UpdateSupplierInput) =>
    prisma.$transaction(async (tx) => {
      const before = await inventoryRepository.findSupplier(id, tx);
      if (!before) throw notFound("Supplier");
      if (input.name) {
        const same = await inventoryRepository.findSupplierByName(input.name, tx);
        if (same && same.id !== id) throw conflict("SUPPLIER_EXISTS", `There is already a supplier called ${input.name}`);
      }
      const supplier = await inventoryRepository.updateSupplier(id, input, tx);
      await auditService.record({ action: "inventory.supplier.updated", entityType: "supplier", entityId: id, before, after: supplier }, tx);
      return supplier;
    }),

  // ─── Purchase orders ───

  listPurchaseOrders: async (actor: AuthUser, location: SessionLocation, query: ListPurchaseOrdersQuery) =>
    (await inventoryRepository.listPurchaseOrders(location.facility.id, query.status)).map((po) => presentOrder(actor, po)),

  getPurchaseOrder: async (actor: AuthUser, location: SessionLocation, id: string) => presentOrder(actor, await findOwnOrder(id, location)),

  createPurchaseOrder: (actor: AuthUser, location: SessionLocation, input: CreatePurchaseOrderInput) =>
    prisma.$transaction(async (tx) => {
      guardCost(actor, input.lines.map((l) => l.unitCostMinor));
      await checkSupplier(input.supplierId, tx);
      await checkLines(input.lines, tx);
      const po = await inventoryRepository.createPurchaseOrder(
        {
          poNumber: await nextFormattedNumber(tx, "purchase_order"),
          facilityId: location.facility.id,
          supplierId: input.supplierId,
          expectedDate: input.expectedDate ?? null,
          notes: input.notes ?? null,
          createdBy: actor.id,
          lines: { create: input.lines.map((l) => ({ medicationId: l.medicationId, quantityOrdered: l.quantityOrdered, unitCostMinor: l.unitCostMinor ?? null })) },
        },
        tx,
      );
      await auditService.record({ action: "inventory.po.created", entityType: "purchase_order", entityId: po.id, metadata: { poNumber: po.poNumber, lines: input.lines.length } }, tx);
      return presentOrder(actor, (await inventoryRepository.findPurchaseOrder(po.id, tx))!);
    }),

  // Drafts only: once ordered, the supplier has the list.
  updatePurchaseOrder: (actor: AuthUser, location: SessionLocation, id: string, input: UpdatePurchaseOrderInput) =>
    prisma.$transaction(async (tx) => {
      await inventoryRepository.lockPurchaseOrder(id, tx);
      const po = await findOwnOrder(id, location, tx);
      if (po.status !== "draft") throw conflict("NOT_DRAFT", "Only a draft purchase order can be changed");
      if (input.supplierId) await checkSupplier(input.supplierId, tx);
      if (input.lines) {
        guardCost(actor, input.lines.map((l) => l.unitCostMinor));
        await checkLines(input.lines, tx);
        // Without the billing privilege the prices already entered by billing staff are kept.
        const keep = new Map(po.lines.map((l) => [l.medicationId, l.unitCostMinor]));
        await inventoryRepository.replaceLines(
          id,
          input.lines.map((l) => ({
            purchaseOrderId: id,
            medicationId: l.medicationId,
            quantityOrdered: l.quantityOrdered,
            unitCostMinor: canSeeMoney(actor) ? (l.unitCostMinor ?? null) : (keep.get(l.medicationId) ?? null),
          })),
          tx,
        );
      }
      await inventoryRepository.updatePurchaseOrder(
        id,
        {
          ...(input.supplierId ? { supplierId: input.supplierId } : {}),
          ...(input.expectedDate !== undefined ? { expectedDate: input.expectedDate } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        tx,
      );
      await auditService.record({ action: "inventory.po.updated", entityType: "purchase_order", entityId: id, metadata: { poNumber: po.poNumber } }, tx);
      return presentOrder(actor, (await inventoryRepository.findPurchaseOrder(id, tx))!);
    }),

  order: (actor: AuthUser, location: SessionLocation, id: string) =>
    transition(actor, location, id, ["draft"], { status: "ordered", orderedAt: new Date(), orderedBy: actor.id }, "inventory.po.ordered"),

  // Nothing received yet: the order is called off.
  cancel: (actor: AuthUser, location: SessionLocation, id: string, reason: string) =>
    transition(actor, location, id, ["draft", "ordered"], { status: "cancelled", closedAt: new Date(), closedBy: actor.id, closeReason: reason }, "inventory.po.cancelled", reason),

  // Part delivered and the rest won't come.
  close: (actor: AuthUser, location: SessionLocation, id: string, reason: string) =>
    transition(actor, location, id, ["partially_received"], { status: "closed", closedAt: new Date(), closedBy: actor.id, closeReason: reason }, "inventory.po.closed", reason),

  // Books a delivery: each line's units go onto the shelf as a batch (topping up the same batch if it
  // is already there), recorded in the ledger. Never more than ordered, never an expired batch.
  receive: (actor: AuthUser, location: SessionLocation, id: string, input: ReceivePurchaseOrderInput) =>
    prisma.$transaction(async (tx) => {
      guardCost(actor, input.lines.map((l) => l.unitCostMinor));
      await inventoryRepository.lockPurchaseOrder(id, tx);
      const po = await findOwnOrder(id, location, tx);
      if (po.status !== "ordered" && po.status !== "partially_received") {
        throw conflict("INVALID_STATUS_CHANGE", po.status === "draft" ? "Mark the order as sent to the supplier first" : `This purchase order is ${po.status.replace("_", " ")}`);
      }
      const today = startOfTodayIn(location.facility.timeZone);
      const lines = new Map(po.lines.map((l) => [l.id, l]));
      const delivered = new Map<string, number>();
      for (const item of input.lines) {
        const line = lines.get(item.lineId);
        if (!line) throw badRequest("INVALID_LINE", "Some lines are not on this purchase order");
        const total = (delivered.get(line.id) ?? 0) + item.quantity;
        if (total > line.quantityOrdered - line.quantityReceived) {
          throw badRequest("TOO_MANY", `${line.medication.name}: only ${line.quantityOrdered - line.quantityReceived} still to receive`);
        }
        delivered.set(line.id, total);
        if (item.expiryDate < today) throw badRequest("EXPIRED_BATCH", `${line.medication.name} batch ${item.batchNumber} has already expired`);

        const existing = await pharmacyRepository.findBatch(location.facility.id, line.medicationId, item.batchNumber, tx);
        if (existing && existing.expiryDate.toISOString().slice(0, 10) !== item.expiryDate.toISOString().slice(0, 10)) {
          throw conflict("BATCH_EXPIRY_MISMATCH", `Batch ${item.batchNumber} of ${line.medication.name} is already on the shelf with expiry ${existing.expiryDate.toISOString().slice(0, 10)}`);
        }
        const batch = await pharmacyRepository.receiveStock(
          { facilityId: location.facility.id, medicationId: line.medicationId, batchNumber: item.batchNumber },
          { expiryDate: item.expiryDate, quantity: item.quantity, unitCostMinor: item.unitCostMinor ?? line.unitCostMinor ?? undefined },
          tx,
        );
        await inventoryRepository.addReceived(line.id, item.quantity, tx);
        await inventoryRepository.recordMovement(
          {
            facilityId: location.facility.id,
            medicationId: line.medicationId,
            inventoryId: batch.id,
            type: "received",
            quantity: item.quantity,
            balanceAfter: batch.quantity,
            purchaseOrderLineId: line.id,
            createdBy: actor.id,
          },
          tx,
        );
      }
      const after = (await inventoryRepository.findPurchaseOrder(id, tx))!;
      const complete = after.lines.every((l) => l.quantityReceived >= l.quantityOrdered);
      await inventoryRepository.updatePurchaseOrder(id, { status: complete ? "received" : "partially_received" }, tx);
      await auditService.record(
        { action: "inventory.po.received", entityType: "purchase_order", entityId: id, metadata: { poNumber: po.poNumber, lines: input.lines.map((l) => ({ lineId: l.lineId, quantity: l.quantity, batchNumber: l.batchNumber })) } },
        tx,
      );
      return presentOrder(actor, (await inventoryRepository.findPurchaseOrder(id, tx))!);
    }),
};
