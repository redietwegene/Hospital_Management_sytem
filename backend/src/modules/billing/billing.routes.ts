import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { billingController } from "./billing.controller.js";
import {
  createRuleSchema,
  createServiceSchema,
  listRulesQuerySchema,
  listServicesQuerySchema,
  paymentModeSchema,
  paymentSchema,
  recentPaymentsQuerySchema,
  unpaidQuerySchema,
  updateRuleSchema,
  updateServiceSchema,
  waiveSchema,
  refundSchema,
  listInvoicesQuerySchema,
  voidInvoiceSchema,
} from "./billing.validation.js";

const router = Router();
const params = validate({ params: idParamSchema });
const managesPrices = requirePermission("billing.price_lists.manage");
const cashier = requireAnyPermission("billing.payments.collect", "billing.read");

router.use("/billing", authenticate);

// Price list: readable by everyone signed in (doctors will see prices when ordering).
router.get("/billing/services", validate({ query: listServicesQuerySchema }), billingController.listServices);
router.post("/billing/services", managesPrices, validate({ body: createServiceSchema }), billingController.createService);
router.patch(
  "/billing/services/:id",
  managesPrices,
  validate({ params: idParamSchema, body: updateServiceSchema }),
  billingController.updateService,
);

// When patients pay: rules per queue step.
router.get(
  "/billing/charge-rules",
  requireAnyPermission("billing.read", "billing.price_lists.manage"),
  validate({ query: listRulesQuerySchema }),
  billingController.listRules,
);
router.post("/billing/charge-rules", managesPrices, validate({ body: createRuleSchema }), billingController.createRule);
router.patch(
  "/billing/charge-rules/:id",
  managesPrices,
  validate({ params: idParamSchema, body: updateRuleSchema }),
  billingController.updateRule,
);
router.delete("/billing/charge-rules/:id", managesPrices, params, billingController.deleteRule);

// Cashier
router.get("/billing/unpaid", cashier, validate({ query: unpaidQuerySchema }), billingController.unpaid);
router.post("/billing/payments", requirePermission("billing.payments.collect"), validate({ body: paymentSchema }), billingController.takePayment);
router.get("/billing/payments", cashier, validate({ query: recentPaymentsQuerySchema }), billingController.recentPayments);
router.get("/billing/payments/:id", cashier, params, billingController.receipt);
// Refunds and invoices
router.post(
  "/billing/payments/:id/refund",
  requirePermission("billing.refunds.approve"),
  validate({ params: idParamSchema, body: refundSchema }),
  billingController.refund,
);
router.get("/billing/refunds/:id", cashier, params, billingController.getRefund);
router.get("/billing/invoices", cashier, validate({ query: listInvoicesQuerySchema }), billingController.listInvoices);
router.get("/billing/invoices/:id", cashier, params, billingController.getInvoice);
router.post(
  "/billing/invoices/:id/void",
  requirePermission("billing.invoices.void"),
  validate({ params: idParamSchema, body: voidInvoiceSchema }),
  billingController.voidInvoice,
);
router.post(
  "/visits/:id/invoices",
  authenticate,
  requireAnyPermission("billing.payments.collect", "billing.claims.manage"),
  params,
  billingController.issueInvoice,
);
router.post(
  "/billing/charges/:id/waive",
  requirePermission("billing.discounts.approve"),
  validate({ params: idParamSchema, body: waiveSchema }),
  billingController.waive,
);

// Per visit
router.get(
  "/visits/:id/bill",
  authenticate,
  requireAnyPermission("billing.read", "billing.payments.collect"),
  params,
  billingController.visitBill,
);
router.patch(
  "/visits/:id/payment-mode",
  authenticate,
  requireAnyPermission("billing.payers.manage", "registration.check_in"),
  validate({ params: idParamSchema, body: paymentModeSchema }),
  billingController.setPaymentMode,
);

export default router;
