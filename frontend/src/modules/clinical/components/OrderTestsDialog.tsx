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
  FormControlLabel,
  Grid,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney, seesMoney } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import {
  CATEGORY_LABELS,
  usePlaceOrder,
  useTestCatalog,
  type ClinicalOrder,
  type OrderCategory,
  type OrderPriority,
} from "../clinical.api";

interface Props {
  visitId: string;
  // Cash patients may have to pay first; others never wait for payment.
  paysCash: boolean;
  // The consultation step, when the patient came through the queue.
  entryId?: string;
  onClose: () => void;
  onOrdered: (order: ClinicalOrder & { sentTo: string[] }, patientSent: boolean) => void;
}

// Pick lab tests and imaging studies; each has its own price.
export const OrderTestsDialog = ({ visitId, paysCash, entryId, onClose, onOrdered }: Props) => {
  const { user } = useAuth();
  const money = seesMoney(user?.permissions);
  const catalog = useTestCatalog();
  const place = usePlaceOrder();
  const [tab, setTab] = useState<OrderCategory>("laboratory");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [priority, setPriority] = useState<OrderPriority>("routine");
  const [note, setNote] = useState("");
  const [where, setWhere] = useState<Partial<Record<OrderCategory, string>>>({});
  const [sendNow, setSendNow] = useState(!!entryId);
  const [error, setError] = useState<string | null>(null);

  if (catalog.isPending || catalog.isError) {
    return (
      <Dialog open onClose={onClose} maxWidth="md" fullWidth>
        <DialogContent>
          {catalog.isPending ? <Loading /> : <LoadError error={catalog.error} onRetry={() => catalog.refetch()} />}
        </DialogContent>
      </Dialog>
    );
  }
  const { tests, currency, performLocations, payBefore } = catalog.data;
  const chosen = tests.filter((t) => selected.includes(t.id));
  const total = chosen.reduce((sum, t) => sum + (t.billableService?.priceMinor ?? 0), 0);
  const categories = [...new Set(chosen.map((t) => t.category))];
  // Without a billing privilege the prices aren't known here, so any test may have a fee.
  const needsPayment = paysCash && categories.some((c) => payBefore[c]) && (!money || total > 0);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tests.filter(
    (t) =>
      t.category === tab && words.every((w) => `${t.name} ${t.code} ${t.specimen ?? ""} ${t.modality ?? ""}`.toLowerCase().includes(w)),
  );
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const submit = async () => {
    setError(null);
    try {
      const order = await place.mutateAsync({
        visitId,
        input: {
          testIds: selected,
          priority,
          clinicalNote: note.trim() || undefined,
          performLocations: Object.fromEntries(categories.filter((c) => where[c]).map((c) => [c, where[c]])),
          completeEntryId: sendNow ? entryId : undefined,
        },
      });
      onOrdered(order, sendNow);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={place.isPending ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>Order tests</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Tabs value={tab} onChange={(_e, v) => setTab(v)}>
            {(["laboratory", "imaging"] as const).map((c) => {
              const count = chosen.filter((t) => t.category === c).length;
              return (
                <Tab
                  key={c}
                  value={c}
                  label={`${c === "imaging" ? "X-ray / Ultrasound" : CATEGORY_LABELS[c]}${count ? ` (${count})` : ""}`}
                />
              );
            })}
          </Tabs>
          <TextField size="small" placeholder="Search tests" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          {shown.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 2 }}>
              {tests.some((t) => t.category === tab)
                ? "No test matches."
                : "No tests set up yet. An administrator adds them under Tests & imaging."}
            </Typography>
          ) : (
            <Grid container spacing={0.5} sx={{ maxHeight: 280, overflowY: "auto" }}>
              {shown.map((t) => (
                <Grid key={t.id} size={{ xs: 12, sm: 6 }}>
                  <FormControlLabel
                    sx={{ width: "100%", m: 0 }}
                    control={<Checkbox checked={selected.includes(t.id)} onChange={() => toggle(t.id)} />}
                    label={
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {t.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[t.specimen ?? t.modality, money && formatMoney(t.billableService?.priceMinor ?? 0, currency)]
                            .filter(Boolean)
                            .join(" · ")}
                        </Typography>
                      </Box>
                    }
                  />
                </Grid>
              ))}
            </Grid>
          )}

          {chosen.length > 0 && (
            <Box>
              <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                {chosen.map((t) => (
                  <Chip key={t.id} label={t.name} onDelete={() => toggle(t.id)} size="small" />
                ))}
              </Stack>
              {money && <Typography sx={{ mt: 1, fontWeight: 700 }}>Total: {formatMoney(total, currency)}</Typography>}
            </Box>
          )}

          {categories.map((c) =>
            performLocations[c].length > 1 ? (
              <TextField
                key={c}
                select
                size="small"
                label={`${CATEGORY_LABELS[c]} done at`}
                value={where[c] ?? performLocations[c][0].id}
                onChange={(e) => setWhere((w) => ({ ...w, [c]: e.target.value }))}
              >
                {performLocations[c].map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.name}
                  </MenuItem>
                ))}
              </TextField>
            ) : performLocations[c].length === 0 ? (
              <Alert key={c} severity="warning">
                No {CATEGORY_LABELS[c].toLowerCase()} location is set up yet. Ask the administrator to add one under Hospital & locations.
              </Alert>
            ) : null,
          )}

          <RadioGroup row value={priority} onChange={(e) => setPriority(e.target.value as OrderPriority)}>
            <FormControlLabel value="routine" control={<Radio />} label="Routine" />
            <FormControlLabel value="urgent" control={<Radio color="error" />} label="Urgent" />
          </RadioGroup>
          <TextField
            label="Clinical information for the lab / radiology (optional)"
            placeholder="e.g. Fever for 3 days, ?malaria"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            multiline
            minRows={2}
          />
          {entryId && (
            <FormControlLabel
              control={<Checkbox checked={sendNow} onChange={(e) => setSendNow(e.target.checked)} />}
              label="The patient goes for the tests now and comes back to me with the results"
            />
          )}
          {needsPayment && (
            <Alert severity="info">
              The patient pays{money ? ` ${formatMoney(total, currency)}` : ""} at the cashier before the tests are done.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={place.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={place.isPending} disabled={selected.length === 0}>
          Order {selected.length > 0 ? `${selected.length} test${selected.length > 1 ? "s" : ""}` : ""}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
