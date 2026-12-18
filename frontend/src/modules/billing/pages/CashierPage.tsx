import PrintIcon from "@mui/icons-material/Print";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useDebounced, useNow } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney, toMinor } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { ageLabel, fullName } from "../../patients/patients.api";
import { waitLabel } from "../../registration/registration.api";
import {
  fetchReceipt,
  METHOD_LABELS,
  useRecentPayments,
  useTakePayment,
  useUnpaid,
  useWaiveCharge,
  type Charge,
  type PaymentMethod,
  type Receipt,
  type UnpaidVisit,
} from "../billing.api";
import { InvoicesTab } from "../components/InvoicesTab";
import { VisitBillDialog } from "../components/VisitBillDialog";
import { printReceipt } from "../print-receipt";

const ReceiptDialog = ({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) => {
  const notify = useNotify();
  const print = () => {
    if (!printReceipt(receipt)) notify("Allow pop-ups for this site to print receipts", "warning");
  };
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Payment received</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <Typography>
            Receipt <strong>{receipt.receiptNumber}</strong> · {fullName(receipt.patient)}
          </Typography>
          <Typography variant="h5">{formatMoney(receipt.amountMinor, receipt.currency)}</Typography>
          {receipt.changeMinor != null && receipt.changeMinor > 0 && (
            <Alert severity="info">Give change: {formatMoney(receipt.changeMinor, receipt.currency)}</Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Done</Button>
        <Button variant="contained" startIcon={<PrintIcon />} onClick={print}>
          Print receipt
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const WaiveDialog = ({ charge, onClose }: { charge: Charge; onClose: () => void }) => {
  const notify = useNotify();
  const waive = useWaiveCharge();
  const [reason, setReason] = useState("");
  const submit = async () => {
    try {
      await waive.mutateAsync({ chargeId: charge.id, reason: reason.trim() });
      notify(`${charge.description} waived`);
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Waive {charge.description}?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
          The patient won't pay {formatMoney(charge.amountMinor, charge.currency)}. The reason is kept in the audit log.
        </Typography>
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus multiline />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={waive.isPending} disabled={reason.trim().length < 3}>
          Waive
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const PaymentPanel = ({ visit }: { visit: UnpaidVisit }) => {
  const { can } = useAuth();
  const notify = useNotify();
  const pay = useTakePayment();
  const [selected, setSelected] = useState<Set<string>>(new Set(visit.charges.map((c) => c.id)));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [tendered, setTendered] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [waiving, setWaiving] = useState<Charge | null>(null);

  const chosen = visit.charges.filter((c) => selected.has(c.id));
  const total = chosen.reduce((sum, c) => sum + c.amountMinor, 0);
  const tenderedMinor = tendered ? toMinor(tendered, visit.currency) : null;
  const change = tenderedMinor != null ? tenderedMinor - total : null;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const submit = async () => {
    try {
      const result = await pay.mutateAsync({
        visitId: visit.id,
        chargeIds: chosen.map((c) => c.id),
        method,
        reference: reference.trim() || undefined,
        tenderedMinor: method === "cash" && tenderedMinor != null ? tenderedMinor : undefined,
      });
      setReceipt(result);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Card>
      <CardHeader
        title={fullName(visit.patient)}
        subheader={`${visit.patient.mrn} · ${ageLabel(visit.patient)} · ${visit.patient.phone}`}
        titleTypographyProps={{ variant: "h6" }}
      />
      <Divider />
      <CardContent>
        {visit.charges.map((c) => (
          <Stack key={c.id} direction="row" spacing={1} sx={{ alignItems: "center", py: 0.5 }}>
            <Checkbox checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
            <Box sx={{ flexGrow: 1 }}>
              <Typography>{c.description}</Typography>
              {c.queueEntry && (
                <Typography variant="caption" color="warning">
                  Waiting to enter {c.queueEntry.location.name} until paid
                </Typography>
              )}
            </Box>
            <Typography sx={{ fontWeight: 600 }}>{formatMoney(c.amountMinor, c.currency)}</Typography>
            {can("billing.discounts.approve") && (
              <Button size="small" onClick={() => setWaiving(c)}>
                Waive
              </Button>
            )}
          </Stack>
        ))}
        <Divider sx={{ my: 2 }} />
        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 2 }}>
          <Typography variant="h6">Total</Typography>
          <Typography variant="h5">{formatMoney(total, visit.currency)}</Typography>
        </Stack>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {Object.entries(METHOD_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            {method === "cash" ? (
              <TextField
                label="Cash received"
                value={tendered}
                onChange={(e) => setTendered(e.target.value)}
                error={tendered !== "" && (tenderedMinor == null || tenderedMinor < total)}
                helperText={
                  change != null && change >= 0 ? `Change: ${formatMoney(change, visit.currency)}` : "Optional — to work out change"
                }
                slotProps={{ htmlInput: { inputMode: "decimal" } }}
              />
            ) : (
              <TextField
                label="Transaction reference"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                helperText="Optional, e.g. mobile-money transaction ID"
              />
            )}
          </Grid>
        </Grid>
        <Button
          variant="contained"
          size="large"
          fullWidth
          sx={{ mt: 2 }}
          onClick={submit}
          loading={pay.isPending}
          disabled={
            chosen.length === 0 ||
            (method === "cash" && tendered !== "" && (tenderedMinor == null || tenderedMinor < total))
          }
        >
          Take payment {chosen.length > 0 && `· ${formatMoney(total, visit.currency)}`}
        </Button>
      </CardContent>
      {receipt && <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />}
      {waiving && <WaiveDialog charge={waiving} onClose={() => setWaiving(null)} />}
    </Card>
  );
};

const RecentReceipts = () => {
  const notify = useNotify();
  const payments = useRecentPayments();
  const [openVisit, setOpenVisit] = useState<string | null>(null);
  if (payments.isPending) return <Loading />;
  if (payments.isError) return <LoadError error={payments.error} onRetry={() => payments.refetch()} />;
  const reprint = async (id: string) => {
    try {
      if (!printReceipt(await fetchReceipt(id))) notify("Allow pop-ups for this site to print receipts", "warning");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };
  return (
    <Card>
      <List>
        {payments.data.length === 0 && (
          <Typography color="textSecondary" sx={{ p: 3, textAlign: "center" }}>
            No payments yet.
          </Typography>
        )}
        {payments.data.map((p) => (
          <ListItemButton key={p.id} onClick={() => setOpenVisit(p.visitId)}>
            <ListItemText
              primary={`${p.receiptNumber} · ${fullName(p.patient)}`}
              secondary={`${new Date(p.receivedAt).toLocaleString()} · ${METHOD_LABELS[p.method]} · open the bill to refund or invoice`}
            />
            <Typography sx={{ fontWeight: 600, mr: 1 }}>{formatMoney(p.amountMinor, p.currency)}</Typography>
            <Tooltip title="Reprint receipt">
              <IconButton
                size="small"
                aria-label={`Reprint ${p.receiptNumber}`}
                onClick={(e) => {
                  e.stopPropagation();
                  reprint(p.id);
                }}
              >
                <PrintIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </ListItemButton>
        ))}
      </List>
      {openVisit && <VisitBillDialog visitId={openVisit} onClose={() => setOpenVisit(null)} />}
    </Card>
  );
};

export const CashierPage = () => {
  const now = useNow();
  const [tab, setTab] = useState<"pay" | "receipts" | "invoices">("pay");
  const [search, setSearch] = useState("");
  // /cashier?visit=<id> opens with that patient selected (e.g. from a queue).
  const [searchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("visit"));
  const q = useDebounced(search.trim());
  const unpaid = useUnpaid(q);
  const selected = unpaid.data?.find((v) => v.id === selectedId) ?? null;

  return (
    <>
      <PageHeader title="Cashier" subtitle="Patients with something to pay, longest waiting first. Paying releases them to their next step." />
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="pay" label="To pay" />
        <Tab value="receipts" label="My receipts" />
        <Tab value="invoices" label="Invoices" />
      </Tabs>

      {tab === "receipts" ? (
        <RecentReceipts />
      ) : tab === "invoices" ? (
        <InvoicesTab />
      ) : (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 5 }}>
            <Card>
              <Box sx={{ p: 2 }}>
                <TextField
                  placeholder="Search name, phone or MRN"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    },
                  }}
                />
              </Box>
              {unpaid.isFetching && <LinearProgress />}
              {unpaid.isPending ? (
                <Loading />
              ) : unpaid.isError ? (
                <Box sx={{ p: 2 }}>
                  <LoadError error={unpaid.error} onRetry={() => unpaid.refetch()} />
                </Box>
              ) : unpaid.data.length === 0 ? (
                <Typography color="textSecondary" sx={{ p: 4, textAlign: "center" }}>
                  Nobody needs to pay right now.
                </Typography>
              ) : (
                <List disablePadding>
                  {unpaid.data.map((v) => (
                    <ListItemButton key={v.id} selected={v.id === selectedId} onClick={() => setSelectedId(v.id)} divider>
                      <ListItemText
                        primary={
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                            <span>{fullName(v.patient)}</span>
                            {v.holding && <Chip size="small" color="warning" label="Waiting to continue" />}
                          </Stack>
                        }
                        secondary={`${v.patient.mrn} · ${v.charges.length} item(s) · waiting ${waitLabel(v.since, now)}`}
                      />
                      <Typography sx={{ fontWeight: 700 }}>{formatMoney(v.totalMinor, v.currency)}</Typography>
                    </ListItemButton>
                  ))}
                </List>
              )}
            </Card>
          </Grid>
          <Grid size={{ xs: 12, md: 7 }}>
            {selected ? (
              <PaymentPanel key={selected.id + selected.charges.map((c) => c.id).join()} visit={selected} />
            ) : (
              <Card>
                <Typography color="textSecondary" sx={{ p: 6, textAlign: "center" }}>
                  Choose a patient on the left.
                </Typography>
              </Card>
            )}
          </Grid>
        </Grid>
      )}
    </>
  );
};
