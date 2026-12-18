import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { inventoryController } from "./inventory.controller.js";
import {
  adjustStockSchema,
  createPurchaseOrderSchema,
  listPurchaseOrdersQuerySchema,
  movementsQuerySchema,
  reasonSchema,
  receivePurchaseOrderSchema,
  supplierSchema,
  updatePurchaseOrderSchema,
  updateSupplierSchema,
} from "./inventory.validation.js";

const router = Router();
const params = validate({ params: idParamSchema });
const reads = requireAnyPermission("inventory.read", "inventory.purchase_orders.manage", "inventory.receive");
const managesOrders = requirePermission("inventory.purchase_orders.manage");

// Stock belongs to the facility of the location the user works at.
router.use("/inventory", authenticate, requireLocation);

router.get("/inventory/stock", reads, inventoryController.stock);
router.post("/inventory/stock/:id/adjust", requirePermission("inventory.adjust"), validate({ params: idParamSchema, body: adjustStockSchema }), inventoryController.adjust);
router.get("/inventory/movements", reads, validate({ query: movementsQuerySchema }), inventoryController.movements);

router.get("/inventory/suppliers", reads, inventoryController.suppliers);
router.post("/inventory/suppliers", requirePermission("inventory.items.manage"), validate({ body: supplierSchema }), inventoryController.createSupplier);
router.patch("/inventory/suppliers/:id", requirePermission("inventory.items.manage"), validate({ params: idParamSchema, body: updateSupplierSchema }), inventoryController.updateSupplier);

router.get("/inventory/purchase-orders", reads, validate({ query: listPurchaseOrdersQuerySchema }), inventoryController.listPurchaseOrders);
router.get("/inventory/purchase-orders/:id", reads, params, inventoryController.getPurchaseOrder);
router.post("/inventory/purchase-orders", managesOrders, validate({ body: createPurchaseOrderSchema }), inventoryController.createPurchaseOrder);
router.patch("/inventory/purchase-orders/:id", managesOrders, validate({ params: idParamSchema, body: updatePurchaseOrderSchema }), inventoryController.updatePurchaseOrder);
router.post("/inventory/purchase-orders/:id/order", managesOrders, params, inventoryController.order);
router.post("/inventory/purchase-orders/:id/cancel", managesOrders, validate({ params: idParamSchema, body: reasonSchema }), inventoryController.cancel);
router.post("/inventory/purchase-orders/:id/close", managesOrders, validate({ params: idParamSchema, body: reasonSchema }), inventoryController.close);
router.post("/inventory/purchase-orders/:id/receive", requirePermission("inventory.receive"), validate({ params: idParamSchema, body: receivePurchaseOrderSchema }), inventoryController.receive);

export default router;
