import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { inventoryService } from "./inventory.service.js";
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

type IdParams = { id: string };
const reason = (req: Request) => (req.body as { reason: string }).reason;

export const inventoryController = {
  stock: async (req: Request, res: Response) => ok(res, await inventoryService.stock(req.user!, req.location!)),
  adjust: async (req: Request<IdParams>, res: Response) => created(res, await inventoryService.adjust(req.user!, req.location!, req.params.id, req.body as AdjustStockInput)),
  movements: async (req: Request, res: Response) => ok(res, await inventoryService.movements(req.location!, req.query as unknown as MovementsQuery)),

  suppliers: async (req: Request, res: Response) => ok(res, await inventoryService.suppliers(req.query.includeInactive === "true")),
  createSupplier: async (req: Request, res: Response) => created(res, await inventoryService.createSupplier(req.body as SupplierInput)),
  updateSupplier: async (req: Request<IdParams>, res: Response) => ok(res, await inventoryService.updateSupplier(req.params.id, req.body as UpdateSupplierInput)),

  listPurchaseOrders: async (req: Request, res: Response) =>
    ok(res, await inventoryService.listPurchaseOrders(req.user!, req.location!, req.query as unknown as ListPurchaseOrdersQuery)),
  getPurchaseOrder: async (req: Request<IdParams>, res: Response) => ok(res, await inventoryService.getPurchaseOrder(req.user!, req.location!, req.params.id)),
  createPurchaseOrder: async (req: Request, res: Response) =>
    created(res, await inventoryService.createPurchaseOrder(req.user!, req.location!, req.body as CreatePurchaseOrderInput)),
  updatePurchaseOrder: async (req: Request<IdParams>, res: Response) =>
    ok(res, await inventoryService.updatePurchaseOrder(req.user!, req.location!, req.params.id, req.body as UpdatePurchaseOrderInput)),
  order: async (req: Request<IdParams>, res: Response) => ok(res, await inventoryService.order(req.user!, req.location!, req.params.id)),
  cancel: async (req: Request<IdParams>, res: Response) => ok(res, await inventoryService.cancel(req.user!, req.location!, req.params.id, reason(req))),
  close: async (req: Request<IdParams>, res: Response) => ok(res, await inventoryService.close(req.user!, req.location!, req.params.id, reason(req))),
  receive: async (req: Request<IdParams>, res: Response) =>
    ok(res, await inventoryService.receive(req.user!, req.location!, req.params.id, req.body as ReceivePurchaseOrderInput)),
};
