import { Request, Response } from "express";
import { created, ok } from "../../utils/response.js";
import { canSeeMoney } from "./billing.access.js";
import { billingService } from "./billing.service.js";
import { invoicesService } from "./invoices.service.js";
import {
  CreateRuleInput,
  CreateServiceInput,
  ListRulesQuery,
  ListServicesQuery,
  PaymentInput,
  PaymentModeInput,
  RecentPaymentsQuery,
  ListInvoicesQuery,
  RefundInput,
  UnpaidQuery,
  UpdateRuleInput,
  UpdateServiceInput,
  WaiveInput,
} from "./billing.validation.js";

type IdParams = { id: string };

export const billingController = {
  listServices: async (req: Request, res: Response) => {
    const { facilityId, includeInactive } = req.query as unknown as ListServicesQuery;
    ok(res, await billingService.listServices(facilityId, req.location, includeInactive));
  },
  createService: async (req: Request, res: Response) => {
    created(res, await billingService.createService(req.location, req.body as CreateServiceInput));
  },
  updateService: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.updateService(req.params.id, req.body as UpdateServiceInput));
  },

  listRules: async (req: Request, res: Response) => {
    const { facilityId } = req.query as unknown as ListRulesQuery;
    ok(res, await billingService.listRules(facilityId, req.location));
  },
  createRule: async (req: Request, res: Response) => {
    created(res, await billingService.createRule(req.location, req.body as CreateRuleInput));
  },
  updateRule: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.updateRule(req.user!, req.params.id, req.body as UpdateRuleInput));
  },
  deleteRule: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.deleteRule(req.user!, req.params.id));
  },

  unpaid: async (req: Request, res: Response) => {
    const { q } = req.query as unknown as UnpaidQuery;
    ok(res, await billingService.unpaid(req.location, q));
  },
  visitBill: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.visitBill(req.params.id));
  },
  takePayment: async (req: Request, res: Response) => {
    created(res, await billingService.takePayment(req.user!, req.location, req.body as PaymentInput));
  },
  recentPayments: async (req: Request, res: Response) => {
    const { mine } = req.query as unknown as RecentPaymentsQuery;
    ok(res, await billingService.recentPayments(req.user!, mine));
  },
  receipt: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.getReceipt(req.params.id));
  },
  waive: async (req: Request<IdParams>, res: Response) => {
    ok(res, await billingService.waive(req.params.id, req.user!, (req.body as WaiveInput).reason));
  },
  refund: async (req: Request<IdParams>, res: Response) => {
    created(res, await invoicesService.refund(req.user!, req.location, req.params.id, req.body as RefundInput));
  },
  getRefund: async (req: Request<IdParams>, res: Response) => {
    ok(res, await invoicesService.getRefund(req.params.id));
  },
  issueInvoice: async (req: Request<IdParams>, res: Response) => {
    created(res, await invoicesService.issue(req.user!, req.location, req.params.id));
  },
  listInvoices: async (req: Request, res: Response) => {
    const facilityId = req.location?.facility.id ?? (await billingService.defaultFacilityId());
    ok(res, await invoicesService.list(facilityId, req.query as unknown as ListInvoicesQuery));
  },
  getInvoice: async (req: Request<IdParams>, res: Response) => {
    ok(res, await invoicesService.getInvoice(req.params.id, req.location));
  },
  voidInvoice: async (req: Request<IdParams>, res: Response) => {
    ok(res, await invoicesService.void(req.user!, req.location, req.params.id, (req.body as { reason: string }).reason));
  },
  setPaymentMode: async (req: Request<IdParams>, res: Response) => {
    const { paymentMode } = req.body as PaymentModeInput;
    const bill = await billingService.setPaymentMode(req.params.id, paymentMode);
    // Reception may change how a patient pays without seeing amounts.
    ok(res, canSeeMoney(req.user!) ? bill : { visitId: req.params.id, paymentMode });
  },
};
