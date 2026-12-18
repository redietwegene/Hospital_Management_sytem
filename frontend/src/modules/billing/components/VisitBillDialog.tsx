import PrintIcon from "@mui/icons-material/Print";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { type FormEvent, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { fullName } from "../../patients/patients.api";
import {
  type BillCharge,
  type ChargeStatus,
  fetchInvoice,
  fetchRefund,
  METHOD_LABELS,
  PAYMENT_MODE_LABELS,
  type PaymentMethod,
  useIssueInvoice,
  useRefund,
  useVisitBill,
  useVoidInvoice,
} from "../billing.api";
import { printInvoice, printRefund } from "../print-receipt";

const STATUS: Record<ChargeStatus, { label: string; color: "success" | "warning" | "default" | "info" }> = {
  unpaid: { label: "Unpaid", color: "warning" },
  paid: { label: "Paid", color: "success" },
  waived: { label: "Waived", color: "info" },
  cancelled: { label: "Cancelled", color: "default" },
  refunded: { label: "Refunded", color: "default" },
};

// Everything charged on one visit, with its invoices and refunds. Billing staff only.
export const VisitBillDialog = ({ visitId, onClose }: { visitId: string; onClose: () => void }) => {
  const { can } = useAuth();
  const notify = useNotify();
  const bill = useVisitBill(visitId);
  const issue = useIssueInvoice();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [refunding, setRefunding] = useState<BillCharge[] | null>(null);
  const [voiding, setVoiding] = useState<{ id: string; invoiceNumber: string } | null>(null);
  const canRefund = can("billing.refunds.approve");
  const canInvoice = can("billing.payments.collect") || can("billing.claims.manage");

  const print = async (load: () => Promise<boolean>) => {
    try {
      if (!(await load())) notify("Allow pop-ups for this site to print", "warning");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  if (bill.isPending || bill.isError) {
    return (
      <Dialog open onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle>Bill</DialogTitle>
        <DialogContent>{bill.isPending ? <Loading /> : <LoadError error={bill.error} onRetry={() => bill.refetch()} />}</DialogContent>
      </Dialog>
    );
  }
  const { visit, charges, totals, currency, invoices, refunds } = bill.data;
  const money = (minor: number) => formatMoney(minor, currency);
  const chosen = charges.filter((c) => selected.has(c.id));
  // A refund gives back money from one payment, so the items must share a receipt.
  const oneReceipt = new Set(chosen.map((c) => c.paymentId)).size <= 1;
  const invoiceable = charges.some((c) => (c.status === "unpaid" || c.status === "paid") && !c.invoiceId);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const issueInvoice = async () => {
    try {
      const invoice = await issue.mutateAsync(visit.id);
      notify(`Invoice ${invoice.invoiceNumber} issued`);
      if (!printInvoice(invoice)) notify("Allow pop-ups for this site to print", "warning");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle component="div">
        <Typography variant="h6" component="h2">
          Bill — {fullName(visit.patient)}
        </Typography>
        <Typography variant="caption" color="textSecondary">
          {visit.patient.mrn} · visit of {new Date(visit.startedAt).toLocaleDateString()} · {PAYMENT_MODE_LABELS[visit.paymentMode]}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {canRefund && <TableCell padding="checkbox" />}
                <TableCell>Item</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {charges.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} align="center" sx={{ py: 3, color: "text.secondary" }}>
                    Nothing charged on this visit.
                  </TableCell>
                </TableRow>
              )}
              {charges.map((c) => (
                <TableRow key={c.id} hover>
                  {canRefund && (
                    <TableCell padding="checkbox">
                      {c.status === "paid" && (
                        <Checkbox size="small" checked={selected.has(c.id)} onChange={() => toggle(c.id)} slotProps={{ input: { "aria-label": `Refund ${c.description}` } }} />
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    {c.description}
                    {c.invoiceId && <Chip size="small" variant="outlined" label="Invoiced" sx={{ ml: 1 }} />}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" color={STATUS[c.status].color} variant={c.status === "paid" ? "filled" : "outlined"} label={STATUS[c.status].label} />
                    {c.payment && (c.status === "paid" || c.status === "refunded") && (
                      <Typography component="span" variant="caption" color="textSecondary" sx={{ ml: 1 }}>
                        {c.payment.receiptNumber}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right" sx={{ textDecoration: ["waived", "cancelled", "refunded"].includes(c.status) ? "line-through" : undefined }}>
                    {money(c.amountMinor)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Stack direction="row" spacing={3} sx={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
            <Typography variant="body2">Paid: <b>{money(totals.paidMinor)}</b></Typography>
            {totals.refundedMinor > 0 && <Typography variant="body2">Refunded: <b>{money(totals.refundedMinor)}</b></Typography>}
            {totals.waivedMinor > 0 && <Typography variant="body2">Waived: <b>{money(totals.waivedMinor)}</b></Typography>}
            <Typography variant="body2">Still owed: <b>{money(totals.unpaidMinor)}</b></Typography>
          </Stack>

          {chosen.length > 0 && !oneReceipt && <Alert severity="info">Choose items paid on the same receipt: each refund goes back against one payment.</Alert>}

          {(invoices.length > 0 || refunds.length > 0) && (
            <Box>
              <Typography variant="overline" color="textSecondary">
                Invoices & refunds
              </Typography>
              <Table size="small">
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell>Invoice {inv.invoiceNumber}</TableCell>
                      <TableCell>{new Date(inv.issuedAt).toLocaleDateString()}</TableCell>
                      <TableCell>{inv.status === "void" ? <Chip size="small" variant="outlined" label="Void" /> : PAYMENT_MODE_LABELS[inv.payer]}</TableCell>
                      <TableCell align="right">{money(inv.totalMinor)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <Tooltip title="Print">
                          <IconButton size="small" onClick={() => print(async () => printInvoice(await fetchInvoice(inv.id)))} aria-label={`Print invoice ${inv.invoiceNumber}`}>
                            <PrintIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        {inv.status === "issued" && can("billing.invoices.void") && (
                          <Button size="small" color="error" onClick={() => setVoiding(inv)}>
                            Void
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {refunds.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>Refund {r.refundNumber}</TableCell>
                      <TableCell>{new Date(r.refundedAt).toLocaleDateString()}</TableCell>
                      <TableCell>{r.reason}</TableCell>
                      <TableCell align="right">−{money(r.amountMinor)}</TableCell>
                      <TableCell align="right">
                        <Tooltip title="Print slip">
                          <IconButton size="small" onClick={() => print(async () => printRefund(await fetchRefund(r.id)))} aria-label={`Print refund ${r.refundNumber}`}>
                            <PrintIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          Close
        </Button>
        {canRefund && (
          <Button color="error" variant="outlined" disabled={chosen.length === 0 || !oneReceipt} onClick={() => setRefunding(chosen)}>
            Refund {chosen.length > 0 ? `${chosen.length} item${chosen.length === 1 ? "" : "s"}` : "selected"}
          </Button>
        )}
        {canInvoice && (
          <Tooltip title={invoiceable ? "" : "Everything is already on an invoice"}>
            <span>
              <Button variant="contained" startIcon={<PrintIcon />} disabled={!invoiceable} loading={issue.isPending} onClick={issueInvoice}>
                Issue invoice
              </Button>
            </span>
          </Tooltip>
        )}
      </DialogActions>
      {refunding && (
        <RefundDialog
          items={refunding}
          currency={currency}
          onClose={(done) => {
            setRefunding(null);
            if (done) setSelected(new Set());
          }}
        />
      )}
      {voiding && <VoidInvoiceDialog invoice={voiding} onClose={() => setVoiding(null)} />}
    </Dialog>
  );
};

const RefundDialog = ({ items, currency, onClose }: { items: BillCharge[]; currency: string; onClose: (done: boolean) => void }) => {
  const notify = useNotify();
  const refund = useRefund();
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const total = items.reduce((s, c) => s + c.amountMinor, 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3 || refund.isPending) return;
    setError(null);
    try {
      const done = await refund.mutateAsync({ paymentId: items[0].paymentId!, chargeIds: items.map((c) => c.id), method, reason: reason.trim() });
      notify(`Refund ${done.refundNumber}: ${formatMoney(done.amountMinor, done.currency)} given back`);
      if (!printRefund(done)) notify("Allow pop-ups for this site to print the refund slip", "warning");
      onClose(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={() => !refund.isPending && onClose(false)} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Refund {formatMoney(total, currency)}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            {items.map((c) => c.description).join(", ")} — paid on receipt {items[0].payment?.receiptNumber}.
          </Typography>
          <TextField select label="Give the money back by" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {Object.entries(METHOD_LABELS).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus multiline helperText="Kept with the refund and in the audit log, e.g. test cancelled" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose(false)} color="inherit" disabled={refund.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="error" disabled={reason.trim().length < 3} loading={refund.isPending}>
          Refund & print slip
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const VoidInvoiceDialog = ({ invoice, onClose }: { invoice: { id: string; invoiceNumber: string }; onClose: () => void }) => {
  const notify = useNotify();
  const voidInvoice = useVoidInvoice();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3 || voidInvoice.isPending) return;
    setError(null);
    try {
      await voidInvoice.mutateAsync({ id: invoice.id, reason: reason.trim() });
      notify(`Invoice ${invoice.invoiceNumber} voided`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Dialog open onClose={() => !voidInvoice.isPending && onClose()} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Void invoice {invoice.invoiceNumber}?</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            The invoice stays on record marked VOID. Its items can then go on a new invoice.
          </Typography>
          <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={voidInvoice.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="error" disabled={reason.trim().length < 3} loading={voidInvoice.isPending}>
          Void invoice
        </Button>
      </DialogActions>
    </Dialog>
  );
};
