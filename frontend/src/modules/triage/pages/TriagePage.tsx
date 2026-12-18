import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  FormControlLabel,
  Grid,
  InputAdornment,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import type { Destination, TriageCategory, VisitDetail } from "../../../types/api";
import { ageLabel, fullName, sexLabel } from "../../patients/patients.api";
import { DestinationPicker } from "../../registration/components/DestinationPicker";
import { TRIAGE_CATEGORIES, useVisit } from "../../registration/registration.api";
import { bmi, useRecordTriage, vitalFlag, type VitalsInput } from "../triage.api";

const VITALS: { key: keyof VitalsInput; label: string; unit: string; step?: string }[] = [
  { key: "temperatureC", label: "Temperature", unit: "°C", step: "0.1" },
  { key: "pulse", label: "Pulse", unit: "/min" },
  { key: "respiratoryRate", label: "Respiratory rate", unit: "/min" },
  { key: "spo2", label: "SpO₂", unit: "%" },
  { key: "systolic", label: "BP systolic", unit: "mmHg" },
  { key: "diastolic", label: "BP diastolic", unit: "mmHg" },
  { key: "weightKg", label: "Weight", unit: "kg", step: "0.1" },
  { key: "heightCm", label: "Height", unit: "cm", step: "0.1" },
  { key: "painScore", label: "Pain (0–10)", unit: "" },
];

export const TriagePage = () => {
  const { visitId } = useParams();
  const visit = useVisit(visitId);
  if (visit.isPending) return <Loading />;
  if (visit.isError) return <LoadError error={visit.error} onRetry={() => visit.refetch()} />;
  return <TriageForm visit={visit.data} />;
};

const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));

const TriageForm = ({ visit }: { visit: VisitDetail }) => {
  const [searchParams] = useSearchParams();
  const entryId = searchParams.get("entry") ?? undefined;
  const navigate = useNavigate();
  const notify = useNotify();
  const record = useRecordTriage();
  const patient = visit.patient;

  const [values, setValues] = useState<Record<keyof VitalsInput, string>>(
    () => Object.fromEntries(VITALS.map((v) => [v.key, ""])) as Record<keyof VitalsInput, string>,
  );
  const [category, setCategory] = useState<TriageCategory | null>(null);
  const [complaint, setComplaint] = useState("");
  const [notes, setNotes] = useState("");
  const currentEntry = visit.queueEntries.find((e) => e.id === entryId);
  // Emergency staff usually keep treating the patient after triage.
  const [nextMode, setNextMode] = useState<"send" | "end" | "stay">(
    !entryId || currentEntry?.service === "emergency" ? "stay" : "send",
  );
  const [destination, setDestination] = useState<Destination | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onDestination = useCallback((d: Destination | null) => setDestination(d), []);

  const vitals = Object.fromEntries(VITALS.map((v) => [v.key, toNumber(values[v.key])])) as unknown as VitalsInput;
  const bmiValue = bmi(vitals.weightKg, vitals.heightCm);
  const closed = visit.status !== "active";

  const submit = async () => {
    if (!category) return;
    setError(null);
    try {
      const result = await record.mutateAsync({
        visitId: visit.id,
        input: {
          category,
          chiefComplaint: complaint.trim() || null,
          notes: notes.trim() || null,
          vitals,
          // "stay": the step stays open with this clinician.
          queueEntryId: nextMode === "stay" ? undefined : entryId,
          next: entryId && nextMode === "send" && destination ? destination : undefined,
          endVisit: !!entryId && nextMode === "end",
        },
      });
      if (result.queue?.next?.awaitingPayment) {
        notify(`Triage saved — next: send ${fullName(patient)} to the Cashier to pay`, "warning");
      } else {
        notify(`Triage saved for ${fullName(patient)}`);
      }
      navigate(entryId ? "/queue" : `/patients/${patient.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader
        title={`Triage — ${fullName(patient)}`}
        subtitle={`${patient.mrn} · ${ageLabel(patient)} · ${sexLabel(patient.sex)} · ${visit.type === "emergency" ? "Emergency visit" : "Outpatient visit"}`}
        actions={
          <>
            <Button onClick={() => navigate(-1)}>Cancel</Button>
            <Button
              variant="contained"
              onClick={submit}
              loading={record.isPending}
              disabled={!category || closed || (nextMode === "send" && !!entryId && !destination)}
            >
              Save triage
            </Button>
          </>
        }
      />
      {closed && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This visit is closed.
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2, whiteSpace: "pre-line" }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={2}>
            <Card>
              <CardHeader title="Vital signs" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Grid container spacing={2}>
                  {VITALS.map((v) => {
                    const flag = vitalFlag(v.key, vitals[v.key], patient.ageYears);
                    return (
                      <Grid key={v.key} size={{ xs: 6, sm: 4 }}>
                        <TextField
                          label={v.label}
                          type="number"
                          value={values[v.key]}
                          onChange={(e) => setValues({ ...values, [v.key]: e.target.value })}
                          color={flag ? "warning" : undefined}
                          focused={flag ? true : undefined}
                          helperText={flag ? (flag === "high" ? "Above normal" : "Below normal") : " "}
                          slotProps={{
                            htmlInput: { step: v.step ?? "1", inputMode: "decimal" },
                            input: {
                              endAdornment: (
                                <InputAdornment position="end">
                                  {flag === "high" && <ArrowUpwardIcon fontSize="small" color="warning" />}
                                  {flag === "low" && <ArrowDownwardIcon fontSize="small" color="warning" />}
                                  {v.unit}
                                </InputAdornment>
                              ),
                            },
                          }}
                        />
                      </Grid>
                    );
                  })}
                </Grid>
                <Typography variant="body2" color="textSecondary">
                  BMI: {bmiValue ?? "—"}
                  {patient.ageYears != null && patient.ageYears < 15 && " · Child: pulse, breathing and blood pressure are not flagged (age-specific ranges)."}
                </Typography>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Complaint" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Stack spacing={2}>
                  <TextField
                    label="Chief complaint"
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    placeholder="e.g. Fever and cough for 3 days"
                  />
                  <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} multiline minRows={2} />
                </Stack>
              </CardContent>
            </Card>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2}>
            <Card>
              <CardHeader title="Urgency" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Stack spacing={1}>
                  {TRIAGE_CATEGORIES.map((c) => (
                    <Button
                      key={c.key}
                      color={c.color}
                      variant={category === c.key ? "contained" : "outlined"}
                      onClick={() => setCategory(c.key)}
                      sx={{ justifyContent: "flex-start", py: 1.25 }}
                    >
                      <Box sx={{ textAlign: "left" }}>
                        <Typography sx={{ fontWeight: 700 }}>{c.label}</Typography>
                        <Typography variant="caption">{c.hint}</Typography>
                      </Box>
                    </Button>
                  ))}
                  {(category === "emergency" || category === "urgent") && (
                    <Alert severity="info">Treated first: this patient won't be held for payment. Any fees stay on the bill.</Alert>
                  )}
                </Stack>
              </CardContent>
            </Card>

            {entryId && (
              <Card>
                <CardHeader title="Next step" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
                <CardContent sx={{ pt: 0 }}>
                  <RadioGroup value={nextMode} onChange={(e) => setNextMode(e.target.value as "send" | "end" | "stay")}>
                    <FormControlLabel value="send" control={<Radio />} label="Send to" />
                    {nextMode === "send" && (
                      <Box sx={{ pl: 4, pb: 1 }}>
                        <DestinationPicker patientId={patient.id} value={destination} onChange={onDestination} label="Location" />
                      </Box>
                    )}
                    <FormControlLabel value="stay" control={<Radio />} label="Keep the patient with me (continue treatment here)" />
                    <FormControlLabel value="end" control={<Radio />} label="Patient leaves — close the visit" />
                  </RadioGroup>
                </CardContent>
              </Card>
            )}
          </Stack>
        </Grid>
      </Grid>
    </>
  );
};
