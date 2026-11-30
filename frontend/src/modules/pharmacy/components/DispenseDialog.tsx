import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { useDebounced } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import type { PatientSummary } from "../../../types/api";
import { fullName, usePatientSearch } from "../../patients/patients.api";
import { type PendingOrder, useDispenseMedication, useMedications } from "../pharmacy.api";

interface Props {
  // The prescription being filled; without one, a supply without prescription (walk-in / OTC).
  order?: PendingOrder;
  // Unexpired units in stock per medication id.
  stock: Map<string, number>;
  onClose: () => void;
}

export const DispenseDialog = ({ order, stock, onClose }: Props) => {
  const notify = useNotify();
  const dispense = useDispenseMedication();
  const { data: medications = [] } = useMedications();

  const [patient, setPatient] = useState<PatientSummary | null>(order?.patient ?? null);
  const [medicationId, setMedicationId] = useState(order?.medicationId ?? "");
  const [quantity, setQuantity] = useState("");
  // A full supply closes the prescription; untick for a partial one (e.g. a few days' ward stock).
  const [completeOrder, setCompleteOrder] = useState(true);

  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const results = usePatientSearch(q, 1, 8);

  const available = medicationId ? (stock.get(medicationId) ?? 0) : null;
  const qty = Number(quantity);
  const validQty = Number.isInteger(qty) && qty > 0;
  const tooMuch = validQty && available !== null && qty > available;
  const canSubmit = !!patient && !!medicationId && validQty && !tooMuch;

  const submit = async () => {
    if (!canSubmit || !patient) return;
    try {
      await dispense.mutateAsync({
        patientId: patient.id,
        medicationId,
        quantity: qty,
        ...(order ? { orderId: order.id, completeOrder } : {}),
      });
      notify(`Dispensed ${qty} to ${fullName(patient)}`);
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{order ? "Fill prescription" : "Dispense without prescription"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {order ? (
            <Stack spacing={0.5}>
              <Typography sx={{ fontWeight: 600 }}>
                {fullName(order.patient)} · {order.patient.mrn}
              </Typography>
              <Typography>
                {order.medication.name} {order.medication.strength} ({order.medication.form})
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {order.dosage} · {order.route} · {order.frequency}
                {order.durationDays ? ` · ${order.durationDays} days` : ""}
              </Typography>
              {order.instructions && (
                <Typography variant="body2" color="text.secondary">
                  “{order.instructions}”
                </Typography>
              )}
              {order.dispensedQuantity > 0 && (
                <Typography variant="body2">Already supplied: {order.dispensedQuantity}</Typography>
              )}
            </Stack>
          ) : (
            <>
              <Autocomplete<PatientSummary>
                options={results.data?.data ?? []}
                value={patient}
                onChange={(_, value) => setPatient(value)}
                inputValue={search}
                onInputChange={(_, value) => setSearch(value)}
                filterOptions={(options) => options}
                getOptionLabel={(p) => `${fullName(p)} · ${p.mrn}`}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                loading={results.isFetching}
                noOptionsText={q ? "No patient found" : "Type a name, phone or MRN"}
                renderInput={(params) => <TextField {...params} label="Patient" autoFocus />}
              />
              <TextField
                select
                label="Medication"
                slotProps={{ select: { native: true } }}
                value={medicationId}
                onChange={(e) => setMedicationId(e.target.value)}
                fullWidth
              >
                <option value=""></option>
                {medications.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.name} {m.strength} ({m.form})
                  </option>
                ))}
              </TextField>
            </>
          )}

          {available !== null &&
            (available === 0 ? (
              <Alert severity="error">None in stock (expired batches are never dispensed).</Alert>
            ) : (
              <Typography variant="body2" color="text.secondary">
                In stock: {available} (the batch expiring first is used)
              </Typography>
            ))}

          <TextField
            label="Quantity to hand out"
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
            error={tooMuch}
            helperText={tooMuch ? `Only ${available} in stock` : "Tablets, capsules, bottles… as counted on the shelf"}
            autoFocus={!!order}
            fullWidth
          />

          {order && (
            <FormControlLabel
              control={<Checkbox checked={completeOrder} onChange={(e) => setCompleteOrder(e.target.checked)} />}
              label="Prescription fully supplied (untick for a partial supply)"
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={!canSubmit} loading={dispense.isPending}>
          Dispense
        </Button>
      </DialogActions>
    </Dialog>
  );
};
