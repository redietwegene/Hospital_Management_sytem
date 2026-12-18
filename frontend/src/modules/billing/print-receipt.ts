import { formatMoney } from "../../utils/money";
import { fullName } from "../patients/patients.api";
import { METHOD_LABELS, type Invoice, type Receipt, type Refund } from "./billing.api";

const escape = (text: string | null | undefined) =>
  (text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Opens a print window with an 80 mm receipt (fits thermal receipt printers and A4 alike).
export const printReceipt = (receipt: Receipt) => {
  const money = (minor: number) => escape(formatMoney(minor, receipt.currency));
  const rows = receipt.items
    .map(
      (i) =>
        `<tr><td>${escape(i.description)}${i.quantity > 1 ? ` × ${i.quantity}` : ""}</td><td class="r">${money(i.amountMinor)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${escape(receipt.receiptNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: "Courier New", monospace; font-size: 12px; width: 72mm; margin: 0 auto; color: #000; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
  .c { text-align: center; } .r { text-align: right; } .muted { color: #333; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 2px 0; vertical-align: top; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  .total td { font-weight: bold; font-size: 14px; }
</style></head><body>
  <h1>${escape(receipt.facility.name)}</h1>
  <div class="c muted">${escape([receipt.facility.addressLine1, receipt.facility.city].filter(Boolean).join(", "))}</div>
  <div class="c muted">${escape(receipt.facility.phone)}</div>
  <hr>
  <div>Receipt: <b>${escape(receipt.receiptNumber)}</b></div>
  <div>Date: ${escape(new Date(receipt.receivedAt).toLocaleString())}</div>
  <div>Patient: ${escape(fullName(receipt.patient))}</div>
  <div>MRN: ${escape(receipt.patient.mrn)}</div>
  <hr>
  <table>${rows}
    <tr><td colspan="2"><hr></td></tr>
    <tr class="total"><td>TOTAL</td><td class="r">${money(receipt.amountMinor)}</td></tr>
    <tr><td>Paid by</td><td class="r">${escape(METHOD_LABELS[receipt.method])}</td></tr>
    ${receipt.reference ? `<tr><td>Reference</td><td class="r">${escape(receipt.reference)}</td></tr>` : ""}
    ${receipt.tenderedMinor != null ? `<tr><td>Received</td><td class="r">${money(receipt.tenderedMinor)}</td></tr>` : ""}
    ${receipt.changeMinor != null ? `<tr><td>Change</td><td class="r">${money(receipt.changeMinor)}</td></tr>` : ""}
  </table>
  <hr>
  <div class="c muted">Cashier: ${escape(receipt.cashier)}</div>
  <div class="c">Thank you</div>
  <script>window.onload = () => { window.print(); };</script>
</body></html>`;

  const win = window.open("", "_blank", "width=420,height=640");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
};

// Writes a document into a new window and prints it. False when the browser blocked the pop-up.
const openPrint = (html: string, width: number) => {
  const win = window.open("", "_blank", `width=${width},height=720`);
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
};

// 80 mm refund slip, signed by the patient when they take the money back.
export const printRefund = (refund: Refund) => {
  const money = (minor: number) => escape(formatMoney(minor, refund.currency));
  const rows = refund.charges.map((i) => `<tr><td>${escape(i.description)}</td><td class="r">${money(i.amountMinor)}</td></tr>`).join("");
  return openPrint(
    `<!doctype html><html><head><meta charset="utf-8"><title>Refund ${escape(refund.refundNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: "Courier New", monospace; font-size: 12px; width: 72mm; margin: 0 auto; color: #000; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; } h2 { font-size: 14px; text-align: center; margin: 4px 0; }
  .c { text-align: center; } .r { text-align: right; }
  table { width: 100%; border-collapse: collapse; } td { padding: 2px 0; vertical-align: top; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; } .total td { font-weight: bold; font-size: 14px; }
  .sign { margin-top: 28px; border-top: 1px solid #000; padding-top: 2px; }
</style></head><body>
  <h1>${escape(refund.facility.name)}</h1>
  <h2>REFUND</h2>
  <hr>
  <div>Refund: <b>${escape(refund.refundNumber)}</b></div>
  <div>Original receipt: ${escape(refund.receiptNumber)}</div>
  <div>Date: ${escape(new Date(refund.refundedAt).toLocaleString())}</div>
  <div>Patient: ${escape(fullName(refund.patient))} (${escape(refund.patient.mrn)})</div>
  <hr>
  <table>${rows}
    <tr><td colspan="2"><hr></td></tr>
    <tr class="total"><td>REFUNDED</td><td class="r">${money(refund.amountMinor)}</td></tr>
    <tr><td>Paid back by</td><td class="r">${escape(METHOD_LABELS[refund.method])}</td></tr>
  </table>
  <div>Reason: ${escape(refund.reason)}</div>
  <hr>
  <div>By: ${escape(refund.refundedByName)}</div>
  <div class="sign">Received by patient (signature)</div>
  <script>window.onload = () => { window.print(); };</script>
</body></html>`,
    420,
  );
};

const PAYER_LABELS: Record<Invoice["payer"], string> = { cash: "Patient (cash)", insurance: "Insurance", credit: "Credit", free: "Free of charge" };
const ITEM_STATUS: Record<Invoice["items"][number]["status"], string> = { unpaid: "Unpaid", paid: "Paid", waived: "Waived", cancelled: "Cancelled", refunded: "Refunded" };

// A4 invoice: the full bill of the visit with what is paid and what is still owed.
export const printInvoice = (invoice: Invoice) => {
  const money = (minor: number) => escape(formatMoney(minor, invoice.currency));
  const rows = invoice.items
    .map(
      (i, n) => `<tr>
        <td>${n + 1}</td><td>${escape(new Date(i.createdAt).toLocaleDateString())}</td><td>${escape(i.description)}</td>
        <td class="r">${i.quantity}</td><td class="r">${money(i.unitPriceMinor)}</td><td class="r">${money(i.amountMinor)}</td>
        <td>${escape(ITEM_STATUS[i.status])}${i.receiptNumber && i.status === "paid" ? ` · ${escape(i.receiptNumber)}` : ""}</td>
      </tr>`,
    )
    .join("");
  // Items waived or cancelled after the invoice was issued: keeps total = paid + not owed + balance.
  const notOwed = invoice.totalMinor - invoice.now.paidMinor - invoice.now.balanceMinor;
  const f = invoice.facility;
  return openPrint(
    `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${escape(invoice.invoiceNumber)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; color: #000; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; }
  h1 { font-size: 20pt; margin: 0; } .muted { color: #444; font-size: 10pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th { text-align: left; border-bottom: 2px solid #000; padding: 6px 4px; font-size: 9.5pt; text-transform: uppercase; }
  td { border-bottom: 1px solid #ccc; padding: 6px 4px; vertical-align: top; } .r { text-align: right; }
  .totals { margin-left: auto; width: 45%; margin-top: 12px; } .totals td { border: 0; padding: 3px 4px; }
  .grand td { font-weight: bold; font-size: 13pt; border-top: 2px solid #000; }
  .void { color: #b00; border: 3px solid #b00; padding: 6px 12px; font-size: 16pt; font-weight: bold; display: inline-block; transform: rotate(-4deg); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; }
</style></head><body>
  <div class="head">
    <div><h1>${escape(f.name)}</h1><div class="muted">${escape([f.addressLine1, f.city].filter(Boolean).join(", "))}</div>
      <div class="muted">${escape([f.phone, f.email].filter(Boolean).join(" · "))}</div></div>
    <div style="text-align:right"><h1>INVOICE</h1><div><b>${escape(invoice.invoiceNumber)}</b></div>
      <div class="muted">Issued ${escape(new Date(invoice.issuedAt).toLocaleDateString())}</div>
      ${invoice.status === "void" ? `<div class="void">VOID</div>` : ""}</div>
  </div>
  <div class="grid">
    <div><b>Patient:</b> ${escape(fullName(invoice.patient))}</div><div><b>Bill to:</b> ${escape(PAYER_LABELS[invoice.payer])}</div>
    <div><b>MRN:</b> ${escape(invoice.patient.mrn)}</div><div><b>Visit:</b> ${escape(new Date(invoice.visit.startedAt).toLocaleDateString())}${invoice.visit.endedAt ? ` – ${escape(new Date(invoice.visit.endedAt).toLocaleDateString())}` : ""}</div>
    <div><b>Phone:</b> ${escape(invoice.patient.phone)}</div>
  </div>
  <table><thead><tr><th>#</th><th>Date</th><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody></table>
  <table class="totals">
    <tr><td>Total billed</td><td class="r">${money(invoice.totalMinor)}</td></tr>
    <tr><td>Paid</td><td class="r">${money(invoice.now.paidMinor)}</td></tr>
    ${notOwed > 0 ? `<tr><td>Waived / not owed</td><td class="r">${money(notOwed)}</td></tr>` : ""}
    <tr class="grand"><td>Balance due</td><td class="r">${money(invoice.now.balanceMinor)}</td></tr>
  </table>
  ${invoice.status === "void" ? `<p><b>Voided</b> ${escape(new Date(invoice.voidedAt!).toLocaleString())} by ${escape(invoice.voidedByName)}: ${escape(invoice.voidReason)}</p>` : ""}
  <p class="muted">Issued by ${escape(invoice.issuedByName)}. Items marked waived, refunded or cancelled are not owed.</p>
  <script>window.onload = () => { window.print(); };</script>
</body></html>`,
    900,
  );
};
