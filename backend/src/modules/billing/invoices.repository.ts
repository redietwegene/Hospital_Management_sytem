import { DbClient, prisma } from "../../config/database.js";
import { InvoiceStatus, PaymentMode, Prisma } from "../../generated/prisma/client.js";
import { patientSummarySelect } from "../patients/patients.types.js";

const itemSelect = {
  id: true,
  description: true,
  quantity: true,
  unitPriceMinor: true,
  amountMinor: true,
  status: true,
  createdAt: true,
  payment: { select: { receiptNumber: true } },
} satisfies Prisma.ChargeSelect;

const facilityForPrint = { select: { name: true, phone: true, addressLine1: true, city: true, email: true } } as const;

export const invoicesRepository = {
  // ─── Refunds ───

  findPayment: (id: string, db: DbClient = prisma) =>
    db.payment.findUnique({
      where: { id },
      select: { id: true, visitId: true, patientId: true, currency: true, receiptNumber: true, visit: { select: { facilityId: true } } },
    }),

  findPaidCharges: (ids: string[], db: DbClient) =>
    db.charge.findMany({
      where: { id: { in: ids } },
      select: { id: true, paymentId: true, status: true, amountMinor: true, invoice: { select: { status: true, invoiceNumber: true } } },
    }),

  createRefund: (data: Prisma.RefundUncheckedCreateInput, db: DbClient) => db.refund.create({ data }),

  // Marks items refunded only if they are still paid by this payment; returns how many changed.
  markRefunded: async (ids: string[], paymentId: string, refundId: string, db: DbClient) =>
    (await db.charge.updateMany({ where: { id: { in: ids }, paymentId, status: "paid" }, data: { status: "refunded", refundId } })).count,

  findRefund: (id: string) =>
    prisma.refund.findUnique({
      where: { id },
      include: {
        charges: { select: { id: true, description: true, quantity: true, amountMinor: true } },
        payment: { select: { receiptNumber: true } },
        visit: { select: { facility: facilityForPrint, patient: { select: patientSummarySelect } } },
      },
    }),

  // ─── Invoices ───

  findVisit: (id: string, db: DbClient = prisma) =>
    db.visit.findUnique({
      where: { id },
      select: { id: true, patientId: true, facilityId: true, paymentMode: true, facility: { select: { currency: true } } },
    }),

  // Items that can go on a new invoice: charged (paid or not) and not on an issued invoice yet.
  invoiceableCharges: (visitId: string, db: DbClient) =>
    db.charge.findMany({
      where: { visitId, status: { in: ["unpaid", "paid"] }, invoiceId: null },
      select: { id: true, status: true, amountMinor: true },
    }),

  // Claims the items for the invoice only if no other invoice took them first.
  attachToInvoice: async (ids: string[], invoiceId: string, db: DbClient) =>
    (await db.charge.updateMany({ where: { id: { in: ids }, invoiceId: null }, data: { invoiceId } })).count,

  createInvoice: (data: Prisma.InvoiceUncheckedCreateInput, db: DbClient) => db.invoice.create({ data }),

  findInvoice: (id: string, db: DbClient = prisma) =>
    db.invoice.findUnique({
      where: { id },
      include: {
        charges: { select: itemSelect, orderBy: { createdAt: "asc" } },
        visit: { select: { startedAt: true, endedAt: true, type: true, facility: facilityForPrint, patient: { select: patientSummarySelect } } },
      },
    }),

  listInvoices: (facilityId: string, filter: { payer?: PaymentMode; status?: InvoiceStatus }, take: number) =>
    prisma.invoice.findMany({
      where: { facilityId, payer: filter.payer, status: filter.status },
      orderBy: { issuedAt: "desc" },
      take,
      include: {
        charges: { select: { status: true, amountMinor: true } },
        visit: { select: { patient: { select: patientSummarySelect } } },
      },
    }),

  visitInvoices: (visitId: string) =>
    prisma.invoice.findMany({ where: { visitId }, orderBy: { issuedAt: "desc" }, select: { id: true, invoiceNumber: true, status: true, totalMinor: true, issuedAt: true, payer: true } }),

  visitRefunds: (visitId: string) =>
    prisma.refund.findMany({ where: { visitId }, orderBy: { refundedAt: "desc" }, select: { id: true, refundNumber: true, amountMinor: true, refundedAt: true, reason: true } }),

  voidInvoice: async (id: string, data: { voidedBy: string; voidReason: string }, db: DbClient) => {
    const { count } = await db.invoice.updateMany({ where: { id, status: "issued" }, data: { ...data, status: "void", voidedAt: new Date() } });
    if (count === 1) await db.charge.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
    return count === 1;
  },

  userName: async (id: string | null) => {
    if (!id) return null;
    const u = await prisma.user.findUnique({ where: { id }, select: { givenName: true, familyName: true } });
    return u ? `${u.givenName} ${u.familyName}` : null;
  },
};
