import { formatMoney } from "../../utils/money";
import { fullName } from "../patients/patients.api";
import { METHOD_LABELS, type Receipt } from "./billing.api";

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
