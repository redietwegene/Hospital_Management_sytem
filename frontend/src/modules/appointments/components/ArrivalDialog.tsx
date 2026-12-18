import PersonAddIcon from "@mui/icons-material/PersonAdd";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useDebounced } from "../../../hooks/useDebounced";
import type { PatientSummary } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { PatientFormDialog } from "../../patients/components/PatientFormDialog";
import { ageLabel, fullName, sexLabel, usePatientSearch } from "../../patients/patients.api";
import { CheckInDialog } from "../../registration/components/CheckInDialog";
import type { Appointment } from "../appointments.api";

// The patient of a booking arrived. A booking made with only a name and phone is first matched to the
// registered patient (or they are registered now); then the normal check-in picks the first queue.
export const ArrivalDialog = ({ appointment, onClose }: { appointment: Appointment; onClose: () => void }) => {
  const { can } = useAuth();
  const [patient, setPatient] = useState<PatientSummary | null>(appointment.patient ?? null);
  const [registering, setRegistering] = useState(false);
  // Phone first: it identifies a person better than a name typed over the phone.
  const [search, setSearch] = useState(appointment.patientPhone?.trim() || appointment.patientName?.trim() || "");
  const q = useDebounced(search.trim());
  const results = usePatientSearch(q, 1, 8);

  if (patient) return <CheckInDialog patient={patient} appointmentId={appointment.id} onClose={onClose} />;
  if (registering) {
    return (
      <PatientFormDialog
        initialSearch={appointment.patientName ?? ""}
        onClose={() => setRegistering(false)}
        onSaved={(saved) => setPatient(saved)}
        onUseExisting={(existing) => setPatient(existing)}
      />
    );
  }

  const matches = q ? (results.data?.data ?? []) : [];
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Who arrived?</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="textSecondary">
            Booked as <strong>{appointment.patientName ?? "—"}</strong>
            {appointment.patientPhone ? ` · ${appointment.patientPhone}` : ""}. Pick their record, or register them if they are new.
          </Typography>
          <TextField
            label="Search by name, phone or MRN"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
          />
          {results.isFetching && <LinearProgress />}
          {q && !results.isFetching && matches.length === 0 && <Alert severity="info">No registered patient found. Register them below.</Alert>}
          {matches.length > 0 && (
            <List dense disablePadding sx={{ border: 1, borderColor: "divider", borderRadius: 2 }}>
              {matches.map((p) => (
                <ListItemButton key={p.id} onClick={() => setPatient(p)}>
                  <ListItemText primary={`${fullName(p)} · ${p.mrn}`} secondary={`${ageLabel(p)} · ${sexLabel(p.sex)} · ${p.phone || "no phone"}`} />
                </ListItemButton>
              ))}
            </List>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          Cancel
        </Button>
        {can("patients.create") && (
          <Button variant="outlined" startIcon={<PersonAddIcon />} onClick={() => setRegistering(true)}>
            Register new patient
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
