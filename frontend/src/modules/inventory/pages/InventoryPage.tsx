import { Alert, Box, Button, Card, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography } from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRightIcon from "@mui/icons-material/KeyboardArrowRight";
import { type FormEvent, Fragment, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { PurchaseOrdersTab } from "../components/PurchaseOrdersTab";
import { SuppliersTab } from "../components/SuppliersTab";
import { ADJUST_REASONS, type AdjustReason, type StockBatch, type StockRow, useAdjustStock, useMovements, useStock } from "../inventory.api";

const LEVEL = { out: { label: "Out of stock", color: "error" }, low: { label: "Low", color: "warning" }, ok: { label: "OK", color: "success" } } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { timeZone: "UTC" });

// Medicine stock of this facility: suppliers, purchase orders, adjustments and the full ledger.
export const InventoryPage = () => {
  const { location } = useAuth();
  const [tab, setTab] = useState<"stock" | "orders" | "suppliers" | "movements">("stock");
  if (!location) return <Alert severity="info">Choose a location first: stock belongs to the facility you work at.</Alert>;
  return (
    <>
      <PageHeader title="Inventory" subtitle={`Medicine stock of ${location.facility.name}: reorder, receive deliveries, and see every change.`} />
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="stock" label="Stock" />
        <Tab value="orders" label="Purchase orders" />
        <Tab value="suppliers" label="Suppliers" />
        <Tab value="movements" label="Movements" />
      </Tabs>
      {tab === "stock" ? <StockTab /> : tab === "orders" ? <PurchaseOrdersTab /> : tab === "suppliers" ? <SuppliersTab /> : <MovementsTab />}
    </>
  );
};

const StockTab = () => {
  const { can } = useAuth();
  const stock = useStock();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [adjusting, setAdjusting] = useState<{ row: StockRow; batch: StockBatch } | null>(null);
  const [onlyAttention, setOnlyAttention] = useState(false);
  if (stock.isPending) return <Loading />;
  if (stock.isError) return <LoadError error={stock.error} onRetry={() => stock.refetch()} />;
  const rows = onlyAttention ? stock.data.filter((r) => r.level !== "ok" || r.expired > 0) : stock.data;
  const counts = { out: stock.data.filter((r) => r.level === "out").length, low: stock.data.filter((r) => r.level === "low").length, expired: stock.data.filter((r) => r.expired > 0).length };
  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
  };

  return (
    <Card>
      <Stack direction="row" spacing={1} sx={{ p: 2, alignItems: "center", flexWrap: "wrap" }}>
        <Chip color="error" variant={counts.out ? "filled" : "outlined"} label={`${counts.out} out of stock`} />
        <Chip color="warning" variant={counts.low ? "filled" : "outlined"} label={`${counts.low} low`} />
        <Chip variant="outlined" label={`${counts.expired} with expired batches`} />
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" onClick={() => setOnlyAttention(!onlyAttention)}>
          {onlyAttention ? "Show all medicines" : "Show only what needs attention"}
        </Button>
      </Stack>
      {stock.isFetching && <LinearProgress />}
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox" />
              <TableCell>Medicine</TableCell>
              <TableCell align="right">Usable</TableCell>
              <TableCell align="right">Reorder at</TableCell>
              <TableCell align="right">On order</TableCell>
              <TableCell align="right">Expired</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 5, color: "text.secondary" }}>
                  {onlyAttention ? "Nothing needs attention." : "No medicines yet. Add them under Administration → Medicines."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <Fragment key={r.id}>
                <TableRow hover onClick={() => r.batches.length && toggle(r.id)} sx={{ cursor: r.batches.length ? "pointer" : "default" }}>
                  <TableCell padding="checkbox">
                    {r.batches.length > 0 && (
                      <IconButton size="small" aria-label={`Batches of ${r.name}`}>
                        {open.has(r.id) ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
                      </IconButton>
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {r.name} {r.strength}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {r.code} · {r.form}
                      {!r.isActive && " · no longer prescribed"}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{r.usable}</TableCell>
                  <TableCell align="right" sx={{ color: r.reorderLevel == null ? "text.disabled" : undefined }}>{r.reorderLevel ?? "—"}</TableCell>
                  <TableCell align="right" sx={{ color: r.onOrder ? undefined : "text.disabled" }}>{r.onOrder || "—"}</TableCell>
                  <TableCell align="right" sx={{ color: r.expired ? "error.main" : "text.disabled" }}>{r.expired || "—"}</TableCell>
                  <TableCell>
                    <Chip size="small" color={LEVEL[r.level].color} variant={r.level === "ok" ? "outlined" : "filled"} label={LEVEL[r.level].label} />
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell colSpan={7} sx={{ py: 0, borderBottom: open.has(r.id) ? undefined : 0 }}>
                    <Collapse in={open.has(r.id)} unmountOnExit>
                      <Table size="small" sx={{ my: 1, "& td, & th": { borderBottom: 0 } }}>
                        <TableHead>
                          <TableRow>
                            <TableCell>Batch</TableCell>
                            <TableCell>Expires</TableCell>
                            <TableCell align="right">On shelf</TableCell>
                            <TableCell />
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {r.batches.map((b) => (
                            <TableRow key={b.id}>
                              <TableCell sx={{ fontFamily: "monospace" }}>{b.batchNumber}</TableCell>
                              <TableCell sx={{ color: b.expired ? "error.main" : undefined }}>
                                {day(b.expiryDate)}
                                {b.expired && " · expired"}
                              </TableCell>
                              <TableCell align="right">{b.quantity}</TableCell>
                              <TableCell align="right">
                                {can("inventory.adjust") && (
                                  <Button size="small" onClick={() => setAdjusting({ row: r, batch: b })}>
                                    Adjust
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </Collapse>
                  </TableCell>
                </TableRow>
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {adjusting && <AdjustDialog row={adjusting.row} batch={adjusting.batch} onClose={() => setAdjusting(null)} />}
    </Card>
  );
};

const AdjustDialog = ({ row, batch, onClose }: { row: StockRow; batch: StockBatch; onClose: () => void }) => {
  const notify = useNotify();
  const adjust = useAdjustStock();
  const [quantity, setQuantity] = useState(String(batch.quantity));
  const [reason, setReason] = useState<AdjustReason>(batch.expired ? "expired" : "count_correction");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const newQuantity = Number(quantity);
  const valid = quantity !== "" && Number.isInteger(newQuantity) && newQuantity >= 0 && newQuantity !== batch.quantity;
  const change = newQuantity - batch.quantity;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || adjust.isPending) return;
    setError(null);
    try {
      await adjust.mutateAsync({ batchId: batch.id, newQuantity, reason, note: note.trim() || null });
      notify(`${row.name} batch ${batch.batchNumber}: now ${newQuantity}`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Dialog open onClose={adjust.isPending ? undefined : onClose} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Adjust {row.name} · {batch.batchNumber}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            The system shows {batch.quantity}. Enter what is really on the shelf.
          </Typography>
          <TextField
            label="Quantity on the shelf"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            autoFocus
            helperText={valid ? `${change > 0 ? "+" : ""}${change} units` : " "}
          />
          <TextField select label="Reason" value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)}>
            {Object.entries(ADJUST_REASONS).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. found during monthly count" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={adjust.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!valid} loading={adjust.isPending}>
          Save adjustment
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const TYPE = { received: { label: "Received", color: "success" }, dispensed: { label: "Dispensed", color: "info" }, adjusted: { label: "Adjusted", color: "warning" } } as const;

const MovementsTab = () => {
  const movements = useMovements();
  if (movements.isPending) return <Loading />;
  if (movements.isError) return <LoadError error={movements.error} onRetry={() => movements.refetch()} />;
  return (
    <Card>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>When</TableCell>
              <TableCell>Medicine · batch</TableCell>
              <TableCell>What</TableCell>
              <TableCell align="right">Change</TableCell>
              <TableCell align="right">Batch after</TableCell>
              <TableCell>By</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {movements.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5, color: "text.secondary" }}>
                  No stock changes yet.
                </TableCell>
              </TableRow>
            )}
            {movements.data.map((m) => (
              <TableRow key={m.id} hover>
                <TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(m.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</TableCell>
                <TableCell>
                  {m.medication.name} {m.medication.strength}
                  <Typography variant="caption" color="textSecondary" component="div" sx={{ fontFamily: "monospace" }}>
                    {m.inventory.batchNumber}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip size="small" variant="outlined" color={TYPE[m.type].color} label={TYPE[m.type].label} />
                  <Typography variant="caption" color="textSecondary" sx={{ ml: 1 }}>
                    {m.purchaseOrder ? m.purchaseOrder.poNumber : m.reason ? ADJUST_REASONS[m.reason] : ""}
                    {m.note ? ` · ${m.note}` : ""}
                  </Typography>
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, color: m.quantity > 0 ? "success.main" : "error.main" }}>
                  {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                </TableCell>
                <TableCell align="right">{m.balanceAfter}</TableCell>
                <TableCell>{m.byName ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Card>
  );
};
