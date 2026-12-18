import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  Stack,
  Switch,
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
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { type Medication, useMedications, useSaveMedication } from "../pharmacy.api";

// Common dosage forms, offered as suggestions; any other form can be typed.
const FORMS = ["Tablet", "Capsule", "Syrup", "Suspension", "Injection", "Infusion", "Cream", "Ointment", "Drops", "Inhaler", "Suppository"];

// The drug formulary: what doctors can prescribe and the pharmacy can stock.
export const MedicinesPage = () => {
  const { can } = useAuth();
  const editable = can("pharmacy.formulary.manage");
  const medications = useMedications(true);
  const save = useSaveMedication();
  const notify = useNotify();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Medication | null | undefined>(undefined);

  const q = search.trim().toLowerCase();
  const rows = (medications.data ?? []).filter(
    (m) => !q || [m.code, m.name, m.genericName ?? "", m.form, m.strength].some((v) => v.toLowerCase().includes(q)),
  );
  const activeCount = (medications.data ?? []).filter((m) => m.isActive).length;

  const toggle = async (m: Medication) => {
    try {
      await save.mutateAsync({ id: m.id, input: { isActive: !m.isActive } });
      notify(m.isActive ? `${m.name} can no longer be prescribed` : `${m.name} can be prescribed again`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Medicines"
        subtitle="The formulary: medicines doctors can prescribe and the pharmacy can stock and dispense."
        actions={
          editable && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>
              Add medicine
            </Button>
          )
        }
      />
      <Card>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ p: 2, alignItems: { sm: "center" } }}>
          <TextField
            placeholder="Search by name, generic name, code or form"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ maxWidth: { sm: 420 } }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
          />
          {medications.data && (
            <Typography variant="body2" color="textSecondary">
              {activeCount} in use · {medications.data.length - activeCount} inactive
            </Typography>
          )}
        </Stack>
        {medications.isPending ? (
          <Loading />
        ) : medications.isError ? (
          <LoadError error={medications.error} onRetry={() => medications.refetch()} />
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Code</TableCell>
                <TableCell>Medicine</TableCell>
                <TableCell>Form</TableCell>
                <TableCell>Strength</TableCell>
                <TableCell>Status</TableCell>
                {editable && <TableCell align="right" />}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                    <Typography color="textSecondary">
                      {q ? `No medicine matches “${search.trim()}”.` : "No medicines yet. Add the ones your hospital uses."}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
              {rows.map((m) => (
                <TableRow key={m.id} hover sx={{ opacity: m.isActive ? 1 : 0.6 }}>
                  <TableCell sx={{ fontFamily: "monospace" }}>{m.code}</TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {m.name}
                    </Typography>
                    {m.genericName && (
                      <Typography variant="caption" color="textSecondary">
                        {m.genericName}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>{m.form}</TableCell>
                  <TableCell>{m.strength}</TableCell>
                  <TableCell>
                    <Chip size="small" variant={m.isActive ? "filled" : "outlined"} color={m.isActive ? "success" : "default"} label={m.isActive ? "In use" : "Inactive"} />
                  </TableCell>
                  {editable && (
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title={m.isActive ? "Stop prescribing" : "Use again"}>
                        <Switch size="small" checked={m.isActive} onChange={() => toggle(m)} disabled={save.isPending} slotProps={{ input: { "aria-label": `${m.name} in use` } }} />
                      </Tooltip>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => setEditing(m)} aria-label={`Edit ${m.name}`}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {editing !== undefined && <MedicineDialog medicine={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
};

const MedicineDialog = ({ medicine, onClose }: { medicine: Medication | null; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveMedication();
  const [code, setCode] = useState(medicine?.code ?? "");
  const [name, setName] = useState(medicine?.name ?? "");
  const [genericName, setGenericName] = useState(medicine?.genericName ?? "");
  const [form, setForm] = useState(medicine?.form ?? "");
  const [strength, setStrength] = useState(medicine?.strength ?? "");
  const [reorder, setReorder] = useState(medicine?.reorderLevel != null ? String(medicine.reorderLevel) : "");
  const [active, setActive] = useState(medicine?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const valid = (medicine || code.trim()) && name.trim() && form.trim() && strength.trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || save.isPending) return;
    setError(null);
    const input = { name: name.trim(), genericName: genericName.trim() || null, form: form.trim(), strength: strength.trim(), reorderLevel: reorder === "" ? null : Number(reorder), isActive: active };
    try {
      await save.mutateAsync(medicine ? { id: medicine.id, input } : { input: { ...input, code: code.trim() } });
      notify(medicine ? `${input.name} updated` : `${input.name} added`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>{medicine ? `Edit ${medicine.name}` : "Add medicine"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                label="Code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required={!medicine}
                disabled={!!medicine}
                helperText={medicine ? "Can't be changed" : "e.g. PCM-500"}
                autoFocus={!medicine}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus={!!medicine} helperText="As written on prescriptions" />
            </Grid>
            <Grid size={12}>
              <TextField label="Generic name" value={genericName} onChange={(e) => setGenericName(e.target.value)} helperText="Optional, e.g. Acetaminophen" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="Form"
                value={form}
                onChange={(e) => setForm(e.target.value)}
                required
                slotProps={{ htmlInput: { list: "medicine-forms" } }}
              />
              <datalist id="medicine-forms">
                {FORMS.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Reorder level" value={reorder} onChange={(e) => setReorder(e.target.value.replace(/\D/g, ""))} inputMode="numeric" helperText="Optional: warn when fewer units are left" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Strength" value={strength} onChange={(e) => setStrength(e.target.value)} required helperText="e.g. 500mg, 250mg/5ml" />
            </Grid>
          </Grid>
          {medicine && (
            <FormControlLabel
              control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />}
              label={active ? "In use: can be prescribed" : "Inactive: can't be prescribed (stock and past prescriptions are kept)"}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!valid} loading={save.isPending}>
          {medicine ? "Save changes" : "Add medicine"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
