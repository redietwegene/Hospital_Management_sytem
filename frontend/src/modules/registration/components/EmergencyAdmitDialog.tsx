import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useDebounced } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import type { PatientSummary, Sex } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { ageLabel, fullName, sexLabel, usePatientSearch } from "../../patients/patients.api";
import { useEmergencyAdmit } from "../registration.api";

// Emergency: whoever receives the patient registers with whatever is known (even nothing),
// admits and starts triage in one step. Details are completed later at reception.
export const EmergencyAdmitDialog = ({ onClose }: { onClose: () => void }) => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const admit = useEmergencyAdmit();
  const [tab, setTab] = useState<"new" | "known">("new");
  const [givenName, setGivenName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [sex, setSex] = useState<Sex>("unknown");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const q = useDebounced(search.trim());
  const results = usePatientSearch(q, 1, 8);

  const start = async (patient?: PatientSummary) => {
    setError(null);
    try {
      const result = await admit.mutateAsync(
        patient
          ? { patientId: patient.id }
          : {
              newPatient: {
                givenName: givenName.trim() || undefined,
                familyName: familyName.trim() || undefined,
                phone: phone.trim() || undefined,
                sex,
                estimatedAgeYears: age.trim() ? Number(age) : undefined,
              },
            },
      );
      navigate(`/triage/${result.visit.id}?entry=${result.entry.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const unknownName = !givenName.trim() || !familyName.trim();

  return (
    <Dialog open onClose={admit.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>New emergency patient</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Enter only what you know now. The patient is admitted to you and never held for payment; reception completes
            the details once they are stable.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <Tabs value={tab} onChange={(_e, v) => setTab(v)}>
            <Tab value="new" label="New / unknown patient" />
            {can("patients.read") && <Tab value="known" label="Already registered" />}
          </Tabs>

          {tab === "new" ? (
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Given name" value={givenName} onChange={(e) => setGivenName(e.target.value)} placeholder="Unknown" autoFocus />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField label="Family name" value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="Unknown" />
              </Grid>
              <Grid size={12}>
                <ToggleButtonGroup exclusive size="small" fullWidth value={sex} onChange={(_e, v: Sex | null) => v && setSex(v)}>
                  <ToggleButton value="female">Female</ToggleButton>
                  <ToggleButton value="male">Male</ToggleButton>
                  <ToggleButton value="other">Other</ToggleButton>
                  <ToggleButton value="unknown">Unknown</ToggleButton>
                </ToggleButtonGroup>
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField
                  label="Approximate age (years)"
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  slotProps={{ htmlInput: { min: 0, max: 130 } }}
                />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField label="Phone (patient or companion)" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Grid>
              {unknownName && (
                <Grid size={12}>
                  <Alert severity="info">
                    Without a full name the record is saved as “Unknown {sexLabel(sex) === "Unknown" ? "Patient" : sexLabel(sex)}” with its own
                    MRN, and flagged for completion.
                  </Alert>
                </Grid>
              )}
            </Grid>
          ) : (
            <>
              <TextField
                placeholder="Search name, phone or MRN"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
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
              <List dense>
                {results.data?.data.map((p) => (
                  <ListItemButton key={p.id} onClick={() => start(p)} disabled={admit.isPending}>
                    <ListItemText primary={fullName(p)} secondary={`${p.mrn} · ${ageLabel(p)} · ${sexLabel(p.sex)} · ${p.phone || "no phone"}`} />
                  </ListItemButton>
                ))}
              </List>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={admit.isPending}>
          Cancel
        </Button>
        {tab === "new" && (
          <Button variant="contained" color="error" onClick={() => start()} loading={admit.isPending}>
            Admit & start triage
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
