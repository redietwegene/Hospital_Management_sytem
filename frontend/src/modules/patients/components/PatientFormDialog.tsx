import EditIcon from "@mui/icons-material/Edit";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PersonAddAlt1Icon from "@mui/icons-material/PersonAddAlt1";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  List,
  ListItem,
  ListItemText,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { useDebounced } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import type { PatientDetail, PatientSummary, Sex } from "../../../types/api";
import {
  ageLabel,
  fullName,
  sexLabel,
  useIdentifierTypes,
  usePatientDuplicates,
  useSavePatient,
  type PatientInput,
} from "../patients.api";

interface PatientFormDialogProps {
  // Editing an existing patient; omit to register a new one.
  patient?: PatientDetail;
  // Text typed in the search box, used to pre-fill name or phone.
  initialSearch?: string;
  onClose: () => void;
  onSaved: (patient: PatientDetail) => void;
  // Registration only: the clerk picked an existing record instead of creating a duplicate.
  onUseExisting?: (patient: PatientSummary) => void;
}

type BirthMode = "date" | "estimate";

// A labelled block of the form ("Name", "Contact"…), as on paper registration forms.
const FormSection = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <Box>
    <Stack direction="row" spacing={1} sx={{ alignItems: "baseline", mb: 1.25 }}>
      <Typography variant="overline" color="text.secondary">
        {title}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.disabled">
          {hint}
        </Typography>
      )}
    </Stack>
    {children}
  </Box>
);

const FieldLabel = ({ children }: { children: React.ReactNode }) => (
  <Typography variant="caption" component="div" color="text.secondary" sx={{ fontWeight: 600, mb: 0.5 }}>
    {children}
  </Typography>
);

// "34 years", "8 months" — shown next to the date of birth so the clerk can double-check it.
const ageFromDate = (iso: string) => {
  const birth = new Date(iso);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) return null;
  if (months < 24) return `${months} month${months === 1 ? "" : "s"}`;
  return `${Math.floor(months / 12)} years`;
};

const prefill = (search = "") => {
  const text = search.trim();
  if (/^[+\d\s()-]{5,}$/.test(text)) return { phone: text, givenName: "", familyName: "" };
  const [givenName = "", ...rest] = text.split(/\s+/);
  return { phone: "", givenName, familyName: rest.join(" ") };
};

const orNull = (value: string) => (value.trim() ? value.trim() : null);

export const PatientFormDialog = ({ patient, initialSearch, onClose, onSaved, onUseExisting }: PatientFormDialogProps) => {
  const notify = useNotify();
  const save = useSavePatient();
  const identifierTypes = useIdentifierTypes();
  const start = patient ? null : prefill(initialSearch);

  const placeholder = patient?.isUnknown;
  const [givenName, setGivenName] = useState(placeholder ? "" : (patient?.givenName ?? start?.givenName ?? ""));
  const [middleName, setMiddleName] = useState(patient?.middleName ?? "");
  const [familyName, setFamilyName] = useState(placeholder ? "" : (patient?.familyName ?? start?.familyName ?? ""));
  const [phone, setPhone] = useState(patient?.phone ?? start?.phone ?? "");
  const [sex, setSex] = useState<Sex>(patient?.sex ?? "unknown");
  const [birthMode, setBirthMode] = useState<BirthMode>(patient?.birthDateEstimated ? "estimate" : "date");
  const [birthDate, setBirthDate] = useState(patient && !patient.birthDateEstimated ? (patient.birthDate ?? "") : "");
  const [ageYears, setAgeYears] = useState(patient?.birthDateEstimated && patient.ageYears != null ? String(patient.ageYears) : "");
  const [ageMonths, setAgeMonths] = useState("");
  const [email, setEmail] = useState(patient?.email ?? "");
  const [addressLine, setAddressLine] = useState(patient?.addressLine ?? "");
  const [city, setCity] = useState(patient?.city ?? "");
  const [region, setRegion] = useState(patient?.region ?? "");
  const [country, setCountry] = useState(patient?.country ?? "");
  const [occupation, setOccupation] = useState(patient?.occupation ?? "");
  const [notes, setNotes] = useState(patient?.notes ?? "");
  const [identifiers, setIdentifiers] = useState<Record<string, string>>(
    Object.fromEntries(patient?.identifiers.map((i) => [i.typeId, i.value]) ?? []),
  );
  const [contact, setContact] = useState({
    name: patient?.contacts[0]?.name ?? "",
    relationship: patient?.contacts[0]?.relationship ?? "",
    phone: patient?.contacts[0]?.phone ?? "",
  });
  const [error, setError] = useState<string | null>(null);

  // Live check for an existing record of the same person (registration only).
  const duplicateQuery = useDebounced({ givenName: givenName.trim(), familyName: familyName.trim(), phone: phone.trim() }, 400);
  const duplicates = usePatientDuplicates(patient ? { givenName: "", familyName: "", phone: "" } : duplicateQuery);
  const matches = patient ? [] : (duplicates.data ?? []);

  const phoneValid = phone.replace(/\D/g, "").length >= 5;
  const valid = givenName.trim() && familyName.trim() && phoneValid;

  const submit = async () => {
    setError(null);
    const hasEstimate = birthMode === "estimate" && ageYears.trim() !== "";
    const input: PatientInput = {
      givenName: givenName.trim(),
      middleName: orNull(middleName),
      familyName: familyName.trim(),
      phone: phone.trim(),
      sex,
      birthDate: birthMode === "date" ? orNull(birthDate) : null,
      estimatedAge: hasEstimate ? { years: Number(ageYears), months: Number(ageMonths || 0) } : null,
      email: orNull(email),
      addressLine: orNull(addressLine),
      city: orNull(city),
      region: orNull(region),
      country: orNull(country),
      occupation: orNull(occupation),
      notes: orNull(notes),
      identifiers: Object.entries(identifiers)
        .filter(([, value]) => value.trim())
        .map(([typeId, value]) => ({ typeId, value: value.trim() })),
      // Only the first contact is edited here; keep any others.
      contacts: [
        ...(contact.name.trim()
          ? [{ name: contact.name.trim(), relationship: orNull(contact.relationship), phone: orNull(contact.phone) }]
          : []),
        ...(patient?.contacts.slice(1).map(({ name, relationship, phone: p }) => ({ name, relationship, phone: p })) ?? []),
      ],
    };
    // Editing: don't overwrite an unchanged estimated birth date with a new estimate from today.
    if (patient?.birthDateEstimated && birthMode === "estimate" && Number(ageYears) === patient.ageYears && !ageMonths) {
      input.estimatedAge = null;
      delete (input as Partial<PatientInput>).birthDate;
    }
    try {
      const saved = await save.mutateAsync({ id: patient?.id, input });
      notify(patient ? "Patient updated" : `Registered — MRN ${saved.mrn}`);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle component="div">
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Box
            sx={(t) => ({
              width: 36,
              height: 36,
              borderRadius: 2,
              display: "grid",
              placeItems: "center",
              color: "primary.main",
              bgcolor: `rgba(${t.vars!.palette.primary.mainChannel} / 0.12)`,
              flexShrink: 0,
            })}
          >
            {patient ? <EditIcon fontSize="small" /> : <PersonAddAlt1Icon fontSize="small" />}
          </Box>
          <Box>
            <Typography variant="h6" component="h2" sx={{ lineHeight: 1.3 }}>
              {patient ? `Edit ${fullName(patient)}` : "Register new patient"}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {patient ? `MRN ${patient.mrn}` : "Only name and phone are required. Everything else can be added later."}
            </Typography>
          </Box>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3}>
          {error && (
            <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>
              {error}
            </Alert>
          )}

          {matches.length > 0 && (
            <Alert severity="warning">
              <AlertTitle>This patient may already be registered</AlertTitle>
              <List dense disablePadding>
                {matches.map((m) => (
                  <ListItem
                    key={m.patient.id}
                    disableGutters
                    secondaryAction={
                      onUseExisting && (
                        <Button size="small" variant="outlined" color="inherit" onClick={() => onUseExisting(m.patient)}>
                          Use this patient
                        </Button>
                      )
                    }
                  >
                    <ListItemText
                      primary={`${fullName(m.patient)} · ${m.patient.mrn}`}
                      secondary={
                        <>
                          {ageLabel(m.patient)} · {sexLabel(m.patient.sex)} · {m.patient.phone}
                          <Box component="span" sx={{ display: "inline-flex", gap: 0.5, ml: 1 }}>
                            {m.reasons.map((r) => (
                              <Chip key={r} size="small" label={r} component="span" />
                            ))}
                          </Box>
                        </>
                      }
                    />
                  </ListItem>
                ))}
              </List>
            </Alert>
          )}

          <FormSection title="Name">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Given name" value={givenName} onChange={(e) => setGivenName(e.target.value)} required autoFocus />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Middle / father's name" value={middleName} onChange={(e) => setMiddleName(e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField label="Family name" value={familyName} onChange={(e) => setFamilyName(e.target.value)} required />
              </Grid>
            </Grid>
          </FormSection>

          <FormSection title="Contact">
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  error={phone.length > 0 && !phoneValid}
                  helperText={phone.length > 0 && !phoneValid ? "Enter at least 5 digits" : "Patient's or guardian's phone"}
                  slotProps={{ htmlInput: { inputMode: "tel" } }}
                />
              </Grid>
            </Grid>
          </FormSection>

          <FormSection title="Sex & age">
            <Grid container spacing={2} sx={{ alignItems: "flex-start" }}>
              <Grid size={{ xs: 12, md: 6 }}>
                <FieldLabel>Sex</FieldLabel>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={sex}
                  onChange={(_e, v: Sex | null) => v && setSex(v)}
                  fullWidth
                  aria-label="Sex"
                >
                  <ToggleButton value="female">Female</ToggleButton>
                  <ToggleButton value="male">Male</ToggleButton>
                  <ToggleButton value="other">Other</ToggleButton>
                  <ToggleButton value="unknown">Unknown</ToggleButton>
                </ToggleButtonGroup>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FieldLabel>Age known as</FieldLabel>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={birthMode}
                  onChange={(_e, v: BirthMode | null) => v && setBirthMode(v)}
                  fullWidth
                  aria-label="Age known as"
                >
                  <ToggleButton value="date">Date of birth</ToggleButton>
                  <ToggleButton value="estimate">Estimated age</ToggleButton>
                </ToggleButtonGroup>
              </Grid>
              {birthMode === "date" ? (
                <Grid size={{ xs: 12, md: 6 }} sx={{ ml: { md: "auto" } }}>
                  <TextField
                    label="Date of birth"
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    helperText={birthDate && ageFromDate(birthDate) ? `Age: ${ageFromDate(birthDate)}` : " "}
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: new Date().toISOString().slice(0, 10) } }}
                  />
                </Grid>
              ) : (
                <Grid size={{ xs: 12, md: 6 }} sx={{ ml: { md: "auto" } }}>
                  <Stack direction="row" spacing={2}>
                    <TextField
                      label="Years"
                      type="number"
                      value={ageYears}
                      onChange={(e) => setAgeYears(e.target.value)}
                      helperText="When the date isn't known"
                      slotProps={{ htmlInput: { min: 0, max: 130 } }}
                    />
                    <TextField
                      label="Months"
                      type="number"
                      value={ageMonths}
                      onChange={(e) => setAgeMonths(e.target.value)}
                      helperText="For babies"
                      slotProps={{ htmlInput: { min: 0, max: 11 } }}
                    />
                  </Stack>
                </Grid>
              )}
            </Grid>
          </FormSection>

          <Accordion defaultExpanded={!!patient}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  More details <Typography component="span" variant="caption" color="text.secondary">(optional)</Typography>
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  ID numbers, address, occupation, emergency contact, notes
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails>
              <Grid container spacing={2}>
                {identifierTypes.data?.map((type) => (
                  <Grid key={type.id} size={{ xs: 12, sm: 6 }}>
                    <TextField
                      label={type.name}
                      value={identifiers[type.id] ?? ""}
                      onChange={(e) => setIdentifiers({ ...identifiers, [type.id]: e.target.value })}
                    />
                  </Grid>
                ))}
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField label="Occupation" value={occupation} onChange={(e) => setOccupation(e.target.value)} />
                </Grid>
                <Grid size={12}>
                  <TextField label="Address" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField label="City / town" value={city} onChange={(e) => setCity(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField label="Region / state" value={region} onChange={(e) => setRegion(e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 2 }}>
                  <TextField
                    label="Country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value.toUpperCase())}
                    helperText="e.g. ET"
                    slotProps={{ htmlInput: { maxLength: 2 } }}
                  />
                </Grid>
                <Grid size={12}>
                  <Typography variant="overline" color="text.secondary">
                    Emergency contact / guardian
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField label="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    label="Relationship"
                    value={contact.relationship}
                    onChange={(e) => setContact({ ...contact, relationship: e.target.value })}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField label="Phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
                </Grid>
                <Grid size={12}>
                  <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} multiline minRows={2} />
                </Grid>
              </Grid>
            </AccordionDetails>
          </Accordion>
        </Stack>
      </DialogContent>
      <DialogActions>
        {!patient && (
          <Typography variant="caption" color="text.secondary" sx={{ mr: "auto", display: { xs: "none", sm: "block" } }}>
            The MRN is assigned automatically.
          </Typography>
        )}
        <Button onClick={onClose} disabled={save.isPending} color="inherit">
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!valid}>
          {patient ? "Save changes" : "Register patient"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
