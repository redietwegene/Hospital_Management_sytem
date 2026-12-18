import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useCallback, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { ApiError, errorMessage } from "../../../services/http/errors";
import type { Destination, PatientSummary, VisitType } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { PAYMENT_MODE_LABELS, type PaymentMode } from "../../billing/billing.api";
import { ageLabel, fullName, sexLabel } from "../../patients/patients.api";
import { useCheckInAppointment } from "../../appointments/appointments.api";
import { useCheckIn, useQueueAction } from "../registration.api";
import { DestinationPicker } from "./DestinationPicker";

// Opens a visit and puts the patient in the first queue. At a desk that also does triage,
// the user can triage straight away instead (registration and triage in one place).
export const CheckInDialog = ({
  patient,
  appointmentId,
  onClose,
}: {
  patient: PatientSummary;
  // Checking in a booked appointment: the booking is marked checked in and linked to the visit.
  appointmentId?: string;
  onClose: () => void;
}) => {
  const { location, can } = useAuth();
  const navigate = useNavigate();
  const notify = useNotify();
  const walkIn = useCheckIn();
  const booked = useCheckInAppointment();
  const checkIn = appointmentId ? booked : walkIn;
  const queueAction = useQueueAction();

  const triageHere = !!location?.services.includes("triage") && can("triage.record");
  const [mode, setMode] = useState<"here" | "send">(triageHere ? "here" : "send");
  const [type, setType] = useState<VisitType>("outpatient");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [destination, setDestination] = useState<Destination | null>(null);
  const [error, setError] = useState<{ message: string; activeVisit?: boolean } | null>(null);
  const onDestination = useCallback((d: Destination | null) => setDestination(d), []);

  const target: Destination | null = mode === "here" && location ? { locationId: location.id, service: "triage" } : destination;
  const busy = checkIn.isPending || queueAction.isPending;

  const submit = async () => {
    if (!target) return;
    setError(null);
    try {
      const input = { patientId: patient.id, type, paymentMode, destination: target };
      const result = appointmentId ? await booked.mutateAsync({ id: appointmentId, input }) : await walkIn.mutateAsync(input);
      if (result.entry.awaitingPayment) {
        notify(`${fullName(patient)} checked in — please send them to the cashier first`, "warning");
        onClose();
      } else if (mode === "here") {
        await queueAction.mutateAsync({ entryId: result.entry.id, action: "start" });
        navigate(`/triage/${result.visit.id}?entry=${result.entry.id}`);
      } else {
        notify(`${fullName(patient)} checked in`);
        onClose();
      }
    } catch (err) {
      const activeVisit = err instanceof ApiError && err.code === "ACTIVE_VISIT_EXISTS";
      setError({ message: errorMessage(err), activeVisit });
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{appointmentId ? "Check in appointment" : "Check in"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5}>
          <div>
            <Typography sx={{ fontWeight: 600 }}>{fullName(patient)}</Typography>
            <Typography variant="body2" color="textSecondary">
              {patient.mrn} · {ageLabel(patient)} · {sexLabel(patient.sex)} · {patient.phone}
            </Typography>
          </div>

          {error && (
            <Alert
              severity="error"
              action={
                error.activeVisit && (
                  <Button color="inherit" size="small" component={RouterLink} to={`/patients/${patient.id}`}>
                    Open patient
                  </Button>
                )
              }
            >
              {error.message}
            </Alert>
          )}

          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <ToggleButtonGroup exclusive size="small" value={type} onChange={(_e, v: VisitType | null) => v && setType(v)}>
              <ToggleButton value="outpatient">Outpatient</ToggleButton>
              <ToggleButton value="emergency">Emergency</ToggleButton>
            </ToggleButtonGroup>
            <TextField select label="Payment" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
              {Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          {type === "emergency" && (
            <Alert severity="info">Emergency patients are treated first; any fees are paid once they are stable.</Alert>
          )}

          {triageHere && (
            <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as "here" | "send")}>
              <FormControlLabel value="here" control={<Radio />} label={`Triage here now (${location?.name})`} />
              <FormControlLabel value="send" control={<Radio />} label="Send to a queue" />
            </RadioGroup>
          )}

          {mode === "send" && <DestinationPicker patientId={patient.id} value={destination} onChange={onDestination} />}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={busy} disabled={!target}>
          {mode === "here" ? "Check in & triage" : "Check in"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
