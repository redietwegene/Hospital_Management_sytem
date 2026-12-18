import { DbClient, prisma } from "../../config/database.js";
import { Prisma, PurchaseOrderStatus } from "../../generated/prisma/client.js";
import { staffNameSelect } from "../users/users.types.js";

const poInclude = {
  supplier: { select: { id: true, name: true, phone: true } },
  lines: { include: { medication: { select: { id: true, code: true, name: true, form: true, strength: true } } }, orderBy: { medication: { name: "asc" } } },
} satisfies Prisma.PurchaseOrderInclude;

export const inventoryRepository = {
  // ─── Ledger ───
  recordMovement: (data: Prisma.StockMovementUncheckedCreateInput, db: DbClient) => db.stockMovement.create({ data }),

  movements: (facilityId: string, medicationId: string | undefined, take: number) =>
    prisma.stockMovement.findMany({
      where: { facilityId, medicationId },
      orderBy: { createdAt: "desc" },
      take,
      include: {
        medication: { select: { id: true, name: true, strength: true, form: true } },
        inventory: { select: { batchNumber: true, expiryDate: true } },
        purchaseOrderLine: { select: { purchaseOrder: { select: { id: true, poNumber: true } } } },
      },
    }),

  userNames: (ids: string[]) => prisma.user.findMany({ where: { id: { in: ids } }, select: staffNameSelect }),

  // ─── Stock ───
  medicationsWithStock: (facilityId: string) =>
    prisma.medication.findMany({
      where: { OR: [{ isActive: true }, { inventory: { some: { facilityId, quantity: { gt: 0 } } } }] },
      include: { inventory: { where: { facilityId }, orderBy: { expiryDate: "asc" } } },
      orderBy: { name: "asc" },
    }),

  // Units still expected from purchase orders that are out with suppliers.
  onOrder: (facilityId: string) =>
    prisma.purchaseOrderLine.findMany({
      where: { purchaseOrder: { facilityId, status: { in: ["ordered", "partially_received"] } } },
      select: { medicationId: true, quantityOrdered: true, quantityReceived: true },
    }),

  lockBatch: async (id: string, db: DbClient) => {
    const rows = await db.$queryRaw<{ id: string; facility_id: string; medication_id: string; quantity: number }[]>`
      SELECT "id", "facility_id", "medication_id", "quantity" FROM "medication_inventory" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return rows[0] ?? null;
  },

  setBatchQuantity: (id: string, quantity: number, db: DbClient) => db.medicationInventory.update({ where: { id }, data: { quantity } }),

  // ─── Suppliers ───
  suppliers: (includeInactive: boolean) =>
    prisma.supplier.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
  findSupplier: (id: string, db: DbClient = prisma) => db.supplier.findUnique({ where: { id } }),
  findSupplierByName: (name: string, db: DbClient = prisma) => db.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" } } }),
  createSupplier: (data: Prisma.SupplierCreateInput, db: DbClient) => db.supplier.create({ data }),
  updateSupplier: (id: string, data: Prisma.SupplierUpdateInput, db: DbClient) => db.supplier.update({ where: { id }, data }),

  // ─── Purchase orders ───
  listPurchaseOrders: (facilityId: string, status: PurchaseOrderStatus | undefined) =>
    prisma.purchaseOrder.findMany({ where: { facilityId, status }, include: poInclude, orderBy: { createdAt: "desc" }, take: 200 }),
  findPurchaseOrder: (id: string, db: DbClient = prisma) => db.purchaseOrder.findUnique({ where: { id }, include: poInclude }),

  // Locks the order so two deliveries can't be booked against it at once.
  lockPurchaseOrder: async (id: string, db: DbClient) => {
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT "id" FROM "purchase_orders" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return rows.length === 1;
  },
  createPurchaseOrder: (data: Prisma.PurchaseOrderUncheckedCreateInput, db: DbClient) => db.purchaseOrder.create({ data }),
  updatePurchaseOrder: (id: string, data: Prisma.PurchaseOrderUncheckedUpdateInput, db: DbClient) => db.purchaseOrder.update({ where: { id }, data }),
  replaceLines: async (purchaseOrderId: string, lines: Prisma.PurchaseOrderLineCreateManyInput[], db: DbClient) => {
    await db.purchaseOrderLine.deleteMany({ where: { purchaseOrderId } });
    await db.purchaseOrderLine.createMany({ data: lines });
  },
  addReceived: (lineId: string, quantity: number, db: DbClient) =>
    db.purchaseOrderLine.update({ where: { id: lineId }, data: { quantityReceived: { increment: quantity } } }),
  activeMedications: (ids: string[], db: DbClient) => db.medication.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } }),
};
