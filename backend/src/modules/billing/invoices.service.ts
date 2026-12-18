import { prisma } from "../../config/database.js";
import { badRequest, conflict, notFound } from "../../utils/errors.js";
import { nextFormattedNumber } from "../../utils/sequences.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { toPatientSummary } from "../patients/patients.types.js";
import { invoicesRepository } from "./invoices.repository.js";
import { ListInvoicesQuery, RefundInput } from "./billing.validation.js";

// Something of another facility than the one the user works at is treated as not found.
const ownFacility = (facilityId: string, location: SessionLocation | undefined) => !location || location.facility.id === facilityId;

const sum = (items: { amountMinor: number }[]) => items.reduce((s, i) => s + i.amountMinor, 0);

export const invoicesService = {
  // ─── Refunds ───

  // Gives back money for items of one payment. The items keep their link to the payment (history)
  // and are marked refunded; nothing else changes (e.g. a cancelled test is cancelled separately).
  refund: (actor: AuthUser, location: SessionLocation | undefined, paymentId: string, input: RefundInput) =>
    prisma.$transaction(async (tx) => {
      const payment = await invoicesRepository.findPayment(paymentId, tx);
      if (!payment || !ownFacility(payment.visit.facilityId, location)) throw notFound("Payment");
      const charges = await invoicesRepository.findPaidCharges(input.chargeIds, tx);
      if (charges.length !== new Set(input.chargeIds).size || charges.some((c) => c.paymentId !== payment.id)) {
        throw badRequest("INVALID_CHARGES", `Some items were not paid on receipt ${payment.receiptNumber}`);
      }
      if (charges.some((c) => c.status !== "paid")) throw conflict("NOT_REFUNDABLE", "Some items were already refunded");
      const invoiced = charges.find((c) => c.invoice?.status === "issued");
      if (invoiced) {
        throw conflict("ITEM_INVOICED", `These items are on invoice ${invoiced.invoice!.invoiceNumber}: void it first, then issue a new one after the refund`);
      }

      const amountMinor = sum(charges);
      const refund = await invoicesRepository.createRefund(
        {
          refundNumber: await nextFormattedNumber(tx, "refund"),
          paymentId: payment.id,
          visitId: payment.visitId,
          patientId: payment.patientId,
          amountMinor,
          currency: payment.currency,
          method: input.method,
          reason: input.reason,
          refundedBy: actor.id,
          locationId: location?.id ?? null,
        },
        tx,
      );
      // Someone refunded the same items at the same moment: undo everything.
      if ((await invoicesRepository.markRefunded(input.chargeIds, payment.id, refund.id, tx)) !== charges.length) {
        throw conflict("NOT_REFUNDABLE", "Some items were just refunded by someone else. Refresh and try again.");
      }
      await auditService.record(
        {
          action: "billing.refund.made",
          entityType: "refund",
          entityId: refund.id,
          patientId: payment.patientId,
          metadata: { refundNumber: refund.refundNumber, receiptNumber: payment.receiptNumber, amountMinor, currency: payment.currency, reason: input.reason },
        },
        tx,
      );
      return refund.id;
    }).then((id) => invoicesService.getRefund(id)),

  getRefund: async (id: string) => {
    const refund = await invoicesRepository.findRefund(id);
    if (!refund) throw notFound("Refund");
    const { visit, payment, ...rest } = refund;
    return {
      ...rest,
      receiptNumber: payment.receiptNumber,
      facility: visit.facility,
      patient: toPatientSummary(visit.patient),
      refundedByName: await invoicesRepository.userName(refund.refundedBy),
    };
  },

  // ─── Invoices ───

  // Bills every charged item of the visit that isn't on an issued invoice yet (paid ones included,
  // so the invoice is the complete bill). Waived and cancelled items are left out.
  issue: (actor: AuthUser, location: SessionLocation | undefined, visitId: string) =>
    prisma.$transaction(async (tx) => {
      const visit = await invoicesRepository.findVisit(visitId, tx);
      if (!visit || !ownFacility(visit.facilityId, location)) throw notFound("Visit");
      const charges = await invoicesRepository.invoiceableCharges(visitId, tx);
      if (charges.length === 0) throw badRequest("NOTHING_TO_INVOICE", "Everything charged on this visit is already on an invoice");

      const invoice = await invoicesRepository.createInvoice(
        {
          invoiceNumber: await nextFormattedNumber(tx, "invoice"),
          visitId,
          patientId: visit.patientId,
          facilityId: visit.facilityId,
          payer: visit.paymentMode,
          totalMinor: sum(charges),
          paidMinor: sum(charges.filter((c) => c.status === "paid")),
          currency: visit.facility.currency,
          issuedBy: actor.id,
        },
        tx,
      );
      if ((await invoicesRepository.attachToInvoice(charges.map((c) => c.id), invoice.id, tx)) !== charges.length) {
        throw conflict("INVOICE_CONFLICT", "Someone else just invoiced this visit. Refresh and try again.");
      }
      await auditService.record(
        {
          action: "billing.invoice.issued",
          entityType: "invoice",
          entityId: invoice.id,
          patientId: visit.patientId,
          metadata: { invoiceNumber: invoice.invoiceNumber, totalMinor: invoice.totalMinor, payer: invoice.payer },
        },
        tx,
      );
      return invoice.id;
    }).then((id) => invoicesService.getInvoice(id, location)),

  // The invoice with each item as it stands now, so a later payment shows up as paid.
  getInvoice: async (id: string, location: SessionLocation | undefined) => {
    const invoice = await invoicesRepository.findInvoice(id);
    if (!invoice || !ownFacility(invoice.facilityId, location)) throw notFound("Invoice");
    const { visit, charges, ...rest } = invoice;
    const items = charges.map(({ payment, ...c }) => ({ ...c, receiptNumber: payment?.receiptNumber ?? null }));
    return {
      ...rest,
      items,
      // Now: paid includes items paid after the invoice; refunded / waived items no longer count.
      now: {
        paidMinor: sum(items.filter((i) => i.status === "paid")),
        balanceMinor: sum(items.filter((i) => i.status === "unpaid")),
      },
      visit: { startedAt: visit.startedAt, endedAt: visit.endedAt, type: visit.type },
      facility: visit.facility,
      patient: toPatientSummary(visit.patient),
      issuedByName: await invoicesRepository.userName(invoice.issuedBy),
      voidedByName: await invoicesRepository.userName(invoice.voidedBy),
    };
  },

  // Recent invoices of the facility, e.g. what insurers or credit customers still owe.
  list: async (facilityId: string, query: ListInvoicesQuery) => {
    const invoices = await invoicesRepository.listInvoices(facilityId, { payer: query.payer, status: query.status }, 200);
    const rows = invoices.map(({ charges, visit, ...inv }) => ({
      ...inv,
      patient: toPatientSummary(visit.patient),
      balanceMinor: sum(charges.filter((c) => c.status === "unpaid")),
    }));
    return query.outstanding ? rows.filter((r) => r.status === "issued" && r.balanceMinor > 0) : rows;
  },

  // Cancels an invoice issued by mistake; its items can go on a new invoice.
  void: async (actor: AuthUser, location: SessionLocation | undefined, id: string, reason: string) => {
    await prisma.$transaction(async (tx) => {
      const invoice = await invoicesRepository.findInvoice(id, tx);
      if (!invoice || !ownFacility(invoice.facilityId, location)) throw notFound("Invoice");
      if (!(await invoicesRepository.voidInvoice(id, { voidedBy: actor.id, voidReason: reason }, tx))) {
        throw conflict("INVOICE_ALREADY_VOID", "This invoice was already voided");
      }
      await auditService.record(
        { action: "billing.invoice.voided", entityType: "invoice", entityId: id, patientId: invoice.patientId, metadata: { invoiceNumber: invoice.invoiceNumber, reason } },
        tx,
      );
    });
    return invoicesService.getInvoice(id, location);
  },

  forVisit: async (visitId: string) => ({
    invoices: await invoicesRepository.visitInvoices(visitId),
    refunds: await invoicesRepository.visitRefunds(visitId),
  }),
};
