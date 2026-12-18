import { formatMoney } from "../../utils/money";
import type { PurchaseOrder } from "./inventory.api";

const escape = (text: string | null | undefined) =>
  (text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// A4 purchase order to send to the supplier. Prices are printed only for billing staff.
export const printPurchaseOrder = (po: PurchaseOrder, facilityName: string, withPrices: boolean, currency: string) => {
  const money = (minor: number | null) => (minor == null ? "" : escape(formatMoney(minor, currency)));
  const rows = po.lines
    .map(
      (l, n) => `<tr><td>${n + 1}</td><td>${escape(l.medication.name)} ${escape(l.medication.strength)}<div class="muted">${escape(l.medication.code)} · ${escape(l.medication.form)}</div></td>
        <td class="r">${l.quantityOrdered}</td>${withPrices ? `<td class="r">${money(l.unitCostMinor)}</td><td class="r">${l.unitCostMinor == null ? "" : money(l.unitCostMinor * l.quantityOrdered)}</td>` : ""}</tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escape(po.poNumber)}</title>
<style>
  @page { size: A4; margin: 16mm; } body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; color: #000; }
  .head { display: flex; justify-content: space-between; margin-bottom: 18px; } h1 { font-size: 20pt; margin: 0; } .muted { color: #444; font-size: 9.5pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th { text-align: left; border-bottom: 2px solid #000; padding: 6px 4px; font-size: 9.5pt; text-transform: uppercase; }
  td { border-bottom: 1px solid #ccc; padding: 6px 4px; vertical-align: top; } .r { text-align: right; }
  .sign { margin-top: 48px; display: flex; gap: 48px; } .sign div { flex: 1; border-top: 1px solid #000; padding-top: 4px; font-size: 9.5pt; }
</style></head><body>
  <div class="head"><div><h1>${escape(facilityName)}</h1></div>
    <div style="text-align:right"><h1>PURCHASE ORDER</h1><div><b>${escape(po.poNumber)}</b></div>
      <div class="muted">Date ${escape(new Date(po.orderedAt ?? po.createdAt).toLocaleDateString())}</div>
      ${po.expectedDate ? `<div class="muted">Deliver by ${escape(new Date(po.expectedDate).toLocaleDateString(undefined, { timeZone: "UTC" }))}</div>` : ""}</div></div>
  <div><b>To:</b> ${escape(po.supplier.name)}${po.supplier.phone ? ` · ${escape(po.supplier.phone)}` : ""}</div>
  <table><thead><tr><th>#</th><th>Item</th><th class="r">Quantity</th>${withPrices ? '<th class="r">Unit price</th><th class="r">Amount</th>' : ""}</tr></thead><tbody>${rows}</tbody></table>
  ${withPrices && po.totalCostMinor != null ? `<p style="text-align:right"><b>Total: ${money(po.totalCostMinor)}</b></p>` : ""}
  ${po.notes ? `<p>${escape(po.notes)}</p>` : ""}
  <div class="sign"><div>Ordered by (name, signature)</div><div>Approved by (name, signature)</div></div>
  <script>window.onload = () => { window.print(); };</script>
</body></html>`;
  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
};
