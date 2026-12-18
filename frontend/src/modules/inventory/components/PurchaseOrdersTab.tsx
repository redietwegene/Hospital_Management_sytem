import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import PrintIcon from "@mui/icons-material/Print";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { type FormEvent, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney, seesMoney, toMajorText, toMinor } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { useMedications } from "../../pharmacy/pharmacy.api";
import { PO_STATUS, type PoStatus, type PurchaseOrder, usePoAction, usePurchaseOrders, useReceivePo, useSavePurchaseOrder, useStock, useSuppliers } from "../inventory.api";
import { printPurchaseOrder } from "../print-po";

export const PurchaseOrdersTab = () => {
  const { can } = useAuth();
  const [status, setStatus] = useState<PoStatus | "">("");
  const orders = usePurchaseOrders(status || undefined);
  const [editing, setEditing] = useState<PurchaseOrder | null | undefined>(undefined);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = orders.data?.find((o) => o.id === openId) ?? null;

  return (
    <Card>
      <Stack direction="row" spacing={2} sx={{ p: 2, alignItems: "center" }}>
        <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value as PoStatus | "")} sx={{ maxWidth: 220 }}>
          <MenuItem value="">All</MenuItem>
          {Object.entries(PO_STATUS).map(([value, s]) => (
            <MenuItem key={value} value={value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        {can("inventory.purchase_orders.manage") && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>
            New purchase order
          </Button>
        )}
      </Stack>
      {orders.isFetching && !orders.isPending && <LinearProgress />}
      {orders.isPending ? (
        <Loading />
      ) : orders.isError ? (
        <LoadError error={orders.error} onRetry={() => orders.refetch()} />
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Order</TableCell>
              <TableCell>Supplier</TableCell>
              <TableCell>Created</TableCell>
              <TableCell>Medicines</TableCell>
              <TableCell>Received</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {orders.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5, color: "text.secondary" }}>
                  No purchase orders{status ? ` that are ${PO_STATUS[status].label.toLowerCase()}` : ""}.
                </TableCell>
              </TableRow>
            )}
            {orders.data.map((o) => {
              const ordered = o.lines.reduce((s, l) => s + l.quantityOrdered, 0);
              const received = o.lines.reduce((s, l) => s + l.quantityReceived, 0);
              return (
                <TableRow key={o.id} hover onClick={() => setOpenId(o.id)} sx={{ cursor: "pointer" }}>
                  <TableCell sx={{ fontFamily: "monospace" }}>{o.poNumber}</TableCell>
                  <TableCell>{o.supplier.name}</TableCell>
                  <TableCell>{new Date(o.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell>{o.lines.map((l) => l.medication.name).join(", ")}</TableCell>
                  <TableCell>
                    {received} / {ordered}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" color={PO_STATUS[o.status].color} label={PO_STATUS[o.status].label} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {open && <OrderDialog order={open} onEdit={() => setEditing(open)} onClose={() => setOpenId(null)} />}
      {editing !== undefined && (
        <OrderFormDialog
          order={editing}
          onClose={(saved) => {
            setEditing(undefined);
            if (saved) setOpenId(saved.id);
          }}
        />
      )}
    </Card>
  );
};

const OrderDialog = ({ order, onEdit, onClose }: { order: PurchaseOrder; onEdit: () => void; onClose: () => void }) => {
  const { can, user, location } = useAuth();
  const notify = useNotify();
  const action = usePoAction();
  const money = seesMoney(user?.permissions);
  const currency = location?.facility.currency ?? "";
  const [asking, setAsking] = useState<"cancel" | "close" | null>(null);
  const [receiving, setReceiving] = useState(false);
  const manage = can("inventory.purchase_orders.manage");

  const markOrdered = async () => {
    try {
      await action.mutateAsync({ id: order.id, action: "order" });
      notify(`${order.poNumber} marked as sent to ${order.supplier.name}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle component="div">
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography variant="h6" component="h2">
            {order.poNumber} · {order.supplier.name}
          </Typography>
          <Chip size="small" color={PO_STATUS[order.status].color} label={PO_STATUS[order.status].label} />
        </Stack>
        <Typography variant="caption" color="textSecondary">
          Created {new Date(order.createdAt).toLocaleDateString()}
          {order.expectedDate && ` · expected ${new Date(order.expectedDate).toLocaleDateString(undefined, { timeZone: "UTC" })}`}
          {order.closeReason && ` · ${order.closeReason}`}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Medicine</TableCell>
                <TableCell align="right">Ordered</TableCell>
                <TableCell align="right">Received</TableCell>
                <TableCell align="right">Still to come</TableCell>
                {money && <TableCell align="right">Unit cost</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {order.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    {l.medication.name} {l.medication.strength}
                    <Typography variant="caption" color="textSecondary" component="div">
                      {l.medication.code} · {l.medication.form}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{l.quantityOrdered}</TableCell>
                  <TableCell align="right">{l.quantityReceived}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600, color: l.remaining ? undefined : "text.disabled" }}>{l.remaining}</TableCell>
                  {money && <TableCell align="right">{l.unitCostMinor != null ? formatMoney(l.unitCostMinor, currency) : "—"}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {money && order.totalCostMinor != null && (
            <Typography variant="body2" sx={{ textAlign: "right" }}>
              Order total: <b>{formatMoney(order.totalCostMinor, currency)}</b>
            </Typography>
          )}
          {order.notes && (
            <Typography variant="body2" color="textSecondary">
              Notes: {order.notes}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        <Button startIcon={<PrintIcon />} color="inherit" onClick={() => !printPurchaseOrder(order, location?.facility.name ?? "", money, currency) && notify("Allow pop-ups for this site to print", "warning")}>
          Print
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        {manage && (order.status === "draft" || order.status === "ordered") && (
          <Button color="error" onClick={() => setAsking("cancel")}>
            Cancel order
          </Button>
        )}
        {manage && order.status === "partially_received" && (
          <Button color="inherit" onClick={() => setAsking("close")}>
            Close — rest won't come
          </Button>
        )}
        {manage && order.status === "draft" && (
          <>
            <Button onClick={onEdit}>Edit</Button>
            <Button variant="contained" onClick={markOrdered} loading={action.isPending}>
              Mark as sent to supplier
            </Button>
          </>
        )}
        {can("inventory.receive") && (order.status === "ordered" || order.status === "partially_received") && (
          <Button variant="contained" onClick={() => setReceiving(true)}>
            Receive delivery
          </Button>
        )}
      </DialogActions>
      {asking && <ReasonDialog order={order} kind={asking} onClose={() => setAsking(null)} />}
      {receiving && <ReceiveDialog order={order} onClose={() => setReceiving(false)} />}
    </Dialog>
  );
};

const ReasonDialog = ({ order, kind, onClose }: { order: PurchaseOrder; kind: "cancel" | "close"; onClose: () => void }) => {
  const notify = useNotify();
  const action = usePoAction();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3 || action.isPending) return;
    try {
      await action.mutateAsync({ id: order.id, action: kind, reason: reason.trim() });
      notify(kind === "cancel" ? `${order.poNumber} cancelled` : `${order.poNumber} closed`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>{kind === "cancel" ? `Cancel ${order.poNumber}?` : `Close ${order.poNumber}?`}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            {kind === "cancel" ? "Nothing has been received. The order stays on record as cancelled." : "What was received stays on the shelf; the rest is no longer expected."}
          </Typography>
          <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          Back
        </Button>
        <Button type="submit" variant="contained" color="error" disabled={reason.trim().length < 3} loading={action.isPending}>
          {kind === "cancel" ? "Cancel order" : "Close order"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

type Line = { medicationId: string; quantity: string; cost: string };

const OrderFormDialog = ({ order, onClose }: { order: PurchaseOrder | null; onClose: (saved?: PurchaseOrder) => void }) => {
  const { user, location } = useAuth();
  const notify = useNotify();
  const save = useSavePurchaseOrder();
  const suppliers = useSuppliers();
  const medications = useMedications();
  const stock = useStock();
  const money = seesMoney(user?.permissions);
  const currency = location?.facility.currency ?? "";
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? "");
  const [expected, setExpected] = useState(order?.expectedDate?.slice(0, 10) ?? "");
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [lines, setLines] = useState<Line[]>(
    order?.lines.map((l) => ({ medicationId: l.medicationId, quantity: String(l.quantityOrdered), cost: l.unitCostMinor != null ? toMajorText(l.unitCostMinor, currency) : "" })) ?? [
      { medicationId: "", quantity: "", cost: "" },
    ],
  );
  const [error, setError] = useState<string | null>(null);

  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  // Below reorder level or out of stock, and not already listed: enough to reach twice the reorder level.
  const addLowStock = () => {
    const listed = new Set(lines.map((l) => l.medicationId));
    const extra = (stock.data ?? [])
      .filter((s) => s.isActive && s.level !== "ok" && !listed.has(s.id))
      .map((s) => ({ medicationId: s.id, quantity: String(Math.max(1, (s.reorderLevel ?? 0) * 2 - s.usable - s.onOrder)), cost: "" }));
    if (extra.length === 0) notify("No other medicine is low or out of stock", "info");
    setLines([...lines.filter((l) => l.medicationId), ...extra]);
  };

  const filled = lines.filter((l) => l.medicationId);
  const badQty = filled.some((l) => !(Number(l.quantity) > 0 && Number.isInteger(Number(l.quantity))));
  const badCost = money && filled.some((l) => l.cost !== "" && toMinor(l.cost, currency) == null);
  const duplicate = new Set(filled.map((l) => l.medicationId)).size !== filled.length;
  const valid = supplierId && filled.length > 0 && !badQty && !badCost && !duplicate;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || save.isPending) return;
    setError(null);
    try {
      const saved = await save.mutateAsync({
        id: order?.id,
        input: {
          supplierId,
          expectedDate: expected || null,
          notes: notes.trim() || null,
          lines: filled.map((l) => ({
            medicationId: l.medicationId,
            quantityOrdered: Number(l.quantity),
            ...(money ? { unitCostMinor: l.cost === "" ? null : toMinor(l.cost, currency) } : {}),
          })),
        },
      });
      notify(order ? `${saved.poNumber} saved` : `${saved.poNumber} created as a draft`);
      onClose(saved);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={() => !save.isPending && onClose()} maxWidth="md" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>{order ? `Edit ${order.poNumber}` : "New purchase order"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {suppliers.data?.length === 0 && <Alert severity="info">Add a supplier first, in the Suppliers tab.</Alert>}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField select label="Supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
                {(suppliers.data ?? []).map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField type="date" label="Expected delivery" value={expected} onChange={(e) => setExpected(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            </Grid>
          </Grid>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="overline" color="textSecondary">
              Medicines
            </Typography>
            <Button size="small" onClick={addLowStock}>
              Add low-stock medicines
            </Button>
          </Stack>
          {lines.map((l, i) => (
            <Stack key={i} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
              <TextField select label="Medicine" value={l.medicationId} onChange={(e) => setLine(i, { medicationId: e.target.value })} sx={{ flex: 3 }}>
                {(medications.data ?? []).map((m) => (
                  <MenuItem key={m.id} value={m.id}>
                    {m.name} {m.strength} ({m.form})
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Quantity" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value.replace(/\D/g, "") })} inputMode="numeric" sx={{ flex: 1 }} />
              {money && (
                <TextField label={`Unit cost (${currency})`} value={l.cost} onChange={(e) => setLine(i, { cost: e.target.value })} inputMode="decimal" sx={{ flex: 1 }} error={l.cost !== "" && toMinor(l.cost, currency) == null} />
              )}
              <IconButton onClick={() => setLines(lines.length > 1 ? lines.filter((_, n) => n !== i) : [{ medicationId: "", quantity: "", cost: "" }])} aria-label="Remove line">
                <DeleteOutlineIcon />
              </IconButton>
            </Stack>
          ))}
          <Box>
            <Button size="small" startIcon={<AddIcon />} onClick={() => setLines([...lines, { medicationId: "", quantity: "", cost: "" }])}>
              Add a medicine
            </Button>
          </Box>
          {duplicate && <Alert severity="warning">A medicine is listed twice: put the total on one line.</Alert>}
          <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} multiline placeholder="Optional, e.g. deliver to the main store" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose()} color="inherit" disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!valid} loading={save.isPending}>
          {order ? "Save draft" : "Create draft"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

type Delivery = { quantity: string; batchNumber: string; expiryDate: string; cost: string };

const ReceiveDialog = ({ order, onClose }: { order: PurchaseOrder; onClose: () => void }) => {
  const { user, location } = useAuth();
  const notify = useNotify();
  const receive = useReceivePo();
  const money = seesMoney(user?.permissions);
  const currency = location?.facility.currency ?? "";
  const open = order.lines.filter((l) => l.remaining > 0);
  const [rows, setRows] = useState<Record<string, Delivery>>(
    Object.fromEntries(open.map((l) => [l.id, { quantity: String(l.remaining), batchNumber: "", expiryDate: "", cost: l.unitCostMinor != null ? toMajorText(l.unitCostMinor, currency) : "" }])),
  );
  const [error, setError] = useState<string | null>(null);
  const set = (id: string, patch: Partial<Delivery>) => setRows({ ...rows, [id]: { ...rows[id], ...patch } });
  // A line counts when it has a quantity; then it needs a batch and expiry.
  const used = open.filter((l) => Number(rows[l.id].quantity) > 0);
  const lineError = (id: string, remaining: number) => {
    const r = rows[id];
    const q = Number(r.quantity);
    if (!(q > 0)) return null;
    if (q > remaining) return `Only ${remaining} still to come`;
    if (!r.batchNumber.trim() || !r.expiryDate) return "Batch and expiry needed";
    return null;
  };
  const valid = used.length > 0 && used.every((l) => !lineError(l.id, l.remaining));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || receive.isPending) return;
    setError(null);
    try {
      const after = await receive.mutateAsync({
        id: order.id,
        lines: used.map((l) => ({
          lineId: l.id,
          quantity: Number(rows[l.id].quantity),
          batchNumber: rows[l.id].batchNumber.trim(),
          expiryDate: rows[l.id].expiryDate,
          ...(money && rows[l.id].cost !== "" ? { unitCostMinor: toMinor(rows[l.id].cost, currency) } : {}),
        })),
      });
      notify(after.status === "received" ? `${order.poNumber} fully received` : `Delivery booked — ${order.poNumber} partly received`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={() => !receive.isPending && onClose()} maxWidth="md" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Receive delivery · {order.poNumber}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            Enter what arrived, with the batch number and expiry printed on the box. Leave a line at 0 if it didn't come.
          </Typography>
          {open.map((l) => {
            const message = lineError(l.id, l.remaining);
            return (
              <Box key={l.id}>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                  {l.medication.name} {l.medication.strength} · {l.remaining} still to come
                </Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <TextField label="Quantity" value={rows[l.id].quantity} onChange={(e) => set(l.id, { quantity: e.target.value.replace(/\D/g, "") })} inputMode="numeric" error={!!message && message.startsWith("Only")} />
                  <TextField label="Batch number" value={rows[l.id].batchNumber} onChange={(e) => set(l.id, { batchNumber: e.target.value })} />
                  <TextField type="date" label="Expiry date" value={rows[l.id].expiryDate} onChange={(e) => set(l.id, { expiryDate: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                  {money && <TextField label={`Unit cost (${currency})`} value={rows[l.id].cost} onChange={(e) => set(l.id, { cost: e.target.value })} inputMode="decimal" />}
                </Stack>
                {message && (
                  <Typography variant="caption" color="error">
                    {message}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={receive.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!valid} loading={receive.isPending}>
          Book delivery
        </Button>
      </DialogActions>
    </Dialog>
  );
};
