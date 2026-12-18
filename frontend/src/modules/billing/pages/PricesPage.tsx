import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditIcon from "@mui/icons-material/Edit";
import {
  Alert,
  Box,
  Button,
  Card,
  CardHeader,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import type { LocationService } from "../../../types/api";
import { formatMoney, toMajorText, toMinor } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { OrderPaymentCard } from "../../clinical/components/OrderPaymentCard";
import { LOCATION_SERVICES, serviceLabel } from "../../settings/location-services";
import { useLocations } from "../../settings/settings.api";
import {
  CATEGORY_LABELS,
  useBillableServices,
  useChargeRuleMutations,
  useChargeRules,
  useSaveBillableService,
  type BillableCategory,
  type BillableService,
} from "../billing.api";

const ServiceDialog = ({ service, currency, onClose }: { service?: BillableService; currency: string; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveBillableService();
  const [name, setName] = useState(service?.name ?? "");
  const [code, setCode] = useState(service?.code ?? "");
  const [category, setCategory] = useState<BillableCategory>(service?.category ?? "consultation");
  const [price, setPrice] = useState(service ? toMajorText(service.priceMinor, currency) : "");
  const [isActive, setIsActive] = useState(service?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const priceMinor = toMinor(price, currency);

  const submit = async () => {
    if (priceMinor == null) return;
    setError(null);
    try {
      await save.mutateAsync({
        id: service?.id,
        input: { name: name.trim(), code: code.trim(), category, priceMinor, ...(service ? { isActive } : {}) },
      });
      notify(service ? "Price saved" : "Service added");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{service ? `Edit ${service.name}` : "New billable service"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Card fee" autoFocus />
          <TextField label="Code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. CARD" />
          <TextField select label="Category" value={category} onChange={(e) => setCategory(e.target.value as BillableCategory)}>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label={`Price (${currency})`}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            error={price !== "" && priceMinor == null}
            helperText={service ? "Applies to new charges only; existing bills keep their price" : " "}
            slotProps={{ htmlInput: { inputMode: "decimal" } }}
          />
          {service && (
            <FormControlLabel control={<Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />} label="Active" />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!name.trim() || !code.trim() || priceMinor == null}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const RuleDialog = ({ services, currency, onClose }: { services: BillableService[]; currency: string; onClose: () => void }) => {
  const notify = useNotify();
  const { create } = useChargeRuleMutations();
  const locations = useLocations(undefined, false);
  const [service, setService] = useState<LocationService>("triage");
  const [locationId, setLocationId] = useState("");
  const [billableServiceId, setBillableServiceId] = useState("");
  const [payBefore, setPayBefore] = useState(true);
  const [oncePerVisit, setOncePerVisit] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const places = (locations.data ?? []).filter((l) => l.services.includes(service));

  const submit = async () => {
    setError(null);
    try {
      await create.mutateAsync({ service, locationId: locationId || null, billableServiceId, payBefore, oncePerVisit });
      notify("Rule added");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={create.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>New payment rule</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="textSecondary">
            When a patient is sent to…
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField
              select
              label="Step"
              value={service}
              onChange={(e) => {
                setService(e.target.value as LocationService);
                setLocationId("");
              }}
            >
              {LOCATION_SERVICES.map((s) => (
                <MenuItem key={s.key} value={s.key}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="At" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              <MenuItem value="">Any location</MenuItem>
              {places.map((l) => (
                <MenuItem key={l.id} value={l.id}>
                  {l.name}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <TextField select label="…charge" value={billableServiceId} onChange={(e) => setBillableServiceId(e.target.value)}>
            {services
              .filter((s) => s.isActive)
              .map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name} — {formatMoney(s.priceMinor, currency)}
                </MenuItem>
              ))}
          </TextField>
          <FormControlLabel
            control={<Switch checked={payBefore} onChange={(e) => setPayBefore(e.target.checked)} />}
            label="Must pay before this step (patient waits at the cashier first)"
          />
          <FormControlLabel
            control={<Switch checked={oncePerVisit} onChange={(e) => setOncePerVisit(e.target.checked)} />}
            label="Charge only once per visit"
          />
          <Alert severity="info">
            Emergency visits, patients triaged Emergency or Urgent, and insurance / credit / free patients are never held — they are charged but pay later. A rule for
            a specific location replaces the "any location" rule there.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={create.isPending} disabled={!billableServiceId}>
          Add rule
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const PricesPage = () => {
  const { can } = useAuth();
  const canManage = can("billing.price_lists.manage");
  const notify = useNotify();
  const services = useBillableServices(true);
  const rules = useChargeRules();
  const { update, remove } = useChargeRuleMutations();
  const [serviceDialog, setServiceDialog] = useState<{ service?: BillableService } | null>(null);
  const [ruleDialog, setRuleDialog] = useState(false);

  if (services.isPending || rules.isPending) return <Loading />;
  if (services.isError) return <LoadError error={services.error} onRetry={() => services.refetch()} />;
  if (rules.isError) return <LoadError error={rules.error} onRetry={() => rules.refetch()} />;
  const currency = services.data.currency;

  const run = async (action: Promise<unknown>, message: string) => {
    try {
      const result = (await action) as { releasedPatients?: number } | undefined;
      const released = result?.releasedPatients ?? 0;
      notify(released > 0 ? `${message} — ${released} waiting patient(s) released` : message);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <>
      <PageHeader title="Prices & payment rules" subtitle={`All prices in ${currency} (the facility currency).`} />

      <Card sx={{ mb: 2 }}>
        <CardHeader
          title="When patients pay"
          subheader={'Each rule says which fee is added when a patient is sent to a step, and whether they must pay at the cashier before that step. Example: to let patients pay after triage, switch off "Rule active" on the Triage row.'}
          titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
          action={
            canManage && (
              <Button startIcon={<AddIcon />} onClick={() => setRuleDialog(true)}>
                Add rule
              </Button>
            )
          }
        />
        <Divider />
        {rules.data.length === 0 ? (
          <Typography color="textSecondary" sx={{ p: 3 }}>
            No rules — nobody is charged automatically.
          </Typography>
        ) : (
          rules.data.map((r) => (
            <Stack
              key={r.id}
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider", alignItems: { sm: "center" }, opacity: r.isActive ? 1 : 0.5 }}
            >
              <Box sx={{ flexGrow: 1 }}>
                {/* The rule as a plain sentence. */}
                <Typography>
                  {r.payBefore ? "Before " : "At "}
                  <strong>{serviceLabel(r.service)}</strong>
                  {r.location ? ` in ${r.location.name}` : ""}, the patient{" "}
                  {r.payBefore ? "must first pay" : "is charged"} <strong>{r.billableService.name}</strong> —{" "}
                  {formatMoney(r.billableService.priceMinor, currency)}
                  {!r.payBefore && " (pays later, is not stopped)"}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {r.oncePerVisit ? "Charged once per visit." : "Charged every time."} Emergency, urgent, insurance, credit and free patients are
                  never stopped.
                  {!r.isActive && " This rule is switched off."}
                  {!r.billableService.isActive && " The service is inactive, so nothing is charged."}
                </Typography>
              </Box>
              {canManage && (
                <Stack direction="row" sx={{ alignItems: "center" }}>
                  <FormControlLabel
                    control={<Switch size="small" checked={r.payBefore} onChange={(e) => run(update.mutateAsync({ id: r.id, input: { payBefore: e.target.checked } }), "Rule updated")} />}
                    label="Must pay first"
                  />
                  <FormControlLabel
                    control={<Switch size="small" checked={r.isActive} onChange={(e) => run(update.mutateAsync({ id: r.id, input: { isActive: e.target.checked } }), "Rule updated")} />}
                    label="Rule active"
                  />
                  <Tooltip title="Delete rule">
                    <IconButton size="small" onClick={() => run(remove.mutateAsync(r.id), "Rule deleted")}>
                      <DeleteOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              )}
            </Stack>
          ))
        )}
      </Card>

      <OrderPaymentCard />

      <Card>
        <CardHeader
          title="Price list"
          titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
          action={
            canManage && (
              <Button startIcon={<AddIcon />} onClick={() => setServiceDialog({})}>
                Add service
              </Button>
            )
          }
        />
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Service</TableCell>
                <TableCell>Code</TableCell>
                <TableCell>Category</TableCell>
                <TableCell align="right">Price</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {services.data.services.map((s) => (
                <TableRow key={s.id} sx={{ opacity: s.isActive ? 1 : 0.5 }}>
                  <TableCell>
                    {s.name} {!s.isActive && <Chip size="small" label="Inactive" />}
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace" }}>{s.code}</TableCell>
                  <TableCell>{CATEGORY_LABELS[s.category]}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>
                    {formatMoney(s.priceMinor, currency)}
                  </TableCell>
                  <TableCell align="right">
                    {canManage && (
                      <IconButton size="small" onClick={() => setServiceDialog({ service: s })}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {services.data.services.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4, color: "text.secondary" }}>
                    No prices yet. Add the card fee and consultation fee first.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {serviceDialog && <ServiceDialog service={serviceDialog.service} currency={currency} onClose={() => setServiceDialog(null)} />}
      {ruleDialog && <RuleDialog services={services.data.services} currency={currency} onClose={() => setRuleDialog(false)} />}
    </>
  );
};
