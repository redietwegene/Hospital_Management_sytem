import CloseIcon from "@mui/icons-material/Close";
import ScienceIcon from "@mui/icons-material/Science";
import SendIcon from "@mui/icons-material/Send";
import StarIcon from "@mui/icons-material/Star";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import HotelIcon from "@mui/icons-material/Hotel";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useDebounced } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { ageLabel, fullName, sexLabel } from "../../patients/patients.api";
import { CompleteDialog } from "../../registration/components/CompleteDialog";
import { triageInfo } from "../../registration/registration.api";
import {
  ITEM_STATUS,
  useChart,
  useDiagnosisMutations,
  useDiagnosisSearch,
  useItemActions,
  useSaveNote,
  type Chart,
  type DiagnosisCertainty,
  type DiagnosisCode,
  type NoteInput,
  type OrderItemView,
} from "../clinical.api";
import { OrderTestsDialog } from "../components/OrderTestsDialog";
import { ResultsView } from "../components/ResultsView";
import { useWards, useAdmitPatient } from "../../inpatient/inpatient.api";
import { useVisitMedicationOrders, useCreateMedicationOrder, useMedications } from "../../pharmacy/pharmacy.api";
import { useScheduleSurgery, useTheatres } from "../../surgery/surgery.api";

const NOTE_FIELDS: {
  key: keyof NoteInput;
  label: string;
  placeholder: string;
}[] = [
  {
    key: "subjective",
    label: "Complaints & history",
    placeholder: "What the patient tells you: main complaint, how long, other symptoms, past history…",
  },
  {
    key: "objective",
    label: "Examination",
    placeholder: "What you find on examination",
  },
  { key: "assessment", label: "Assessment", placeholder: "Your impression" },
  { key: "plan", label: "Plan", placeholder: "Treatment, advice, follow-up" },
];

const toInput = (values: Record<keyof NoteInput, string>): NoteInput =>
  Object.fromEntries(NOTE_FIELDS.map((f) => [f.key, values[f.key].trim() || null])) as unknown as NoteInput;

export const ConsultationPage = () => {
  const { visitId } = useParams();
  const chart = useChart(visitId);
  if (chart.isPending) return <Loading />;
  if (chart.isError) return <LoadError error={chart.error} onRetry={() => chart.refetch()} />;
  return <Consultation chart={chart.data} />;
};

const Consultation = ({ chart }: { chart: Chart }) => {
  const [searchParams] = useSearchParams();
  const entryId = searchParams.get("entry") ?? undefined;
  const navigate = useNavigate();
  const notify = useNotify();
  const { user, can } = useAuth();
  const saveNote = useSaveNote();
  const { patient, visit } = chart;
  const active = visit.status === "active";
  const triage = triageInfo(visit.triageCategory);

  const myNote = chart.notes.find((n) => n.authorId === user?.id);
  const [values, setValues] = useState<Record<keyof NoteInput, string>>(
    () =>
      Object.fromEntries(
        NOTE_FIELDS.map((f) => [f.key, myNote?.[f.key] ?? (f.key === "subjective" ? (chart.triage?.chiefComplaint ?? "") : "")]),
      ) as Record<keyof NoteInput, string>,
  );
  const dirty = NOTE_FIELDS.some((f) => (values[f.key].trim() || null) !== (myNote?.[f.key] ?? null));
  const [ordering, setOrdering] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [admitting, setAdmitting] = useState(false);
  const [schedulingSurgery, setSchedulingSurgery] = useState(false);

  // Nothing typed is lost when the doctor moves on.
  const saveIfNeeded = async () => {
    if (!dirty || !can("clinical.notes.write")) return true;
    try {
      await saveNote.mutateAsync({ visitId: visit.id, input: toInput(values) });
      return true;
    } catch (err) {
      notify(errorMessage(err), "error");
      return false;
    }
  };

  const save = async () => {
    if (await saveIfNeeded()) notify("Note saved");
  };

  const otherNotes = chart.notes.filter((n) => n.authorId !== user?.id);

  return (
    <>
      <PageHeader
        title={fullName(patient)}
        subtitle={`${patient.mrn} · ${ageLabel(patient)} · ${sexLabel(patient.sex)} · visit started ${new Date(visit.startedAt).toLocaleString()}`}
        actions={
          <>
            {active && can("clinical.orders.create") && (
              <Button startIcon={<ScienceIcon />} variant="outlined" onClick={async () => (await saveIfNeeded()) && setOrdering(true)}>
                Order lab / imaging
              </Button>
            )}
            {active && can("inpatient.admit") && visit.type !== "inpatient" && (
              <Button startIcon={<HotelIcon />} variant="outlined" color="secondary" onClick={async () => (await saveIfNeeded()) && setAdmitting(true)}>
                Admit to Ward
              </Button>
            )}
            {active && (
              <Button variant="outlined" color="error" onClick={async () => (await saveIfNeeded()) && setSchedulingSurgery(true)}>
                Schedule Surgery
              </Button>
            )}
            {active && entryId && (
              <Button startIcon={<SendIcon />} variant="contained" onClick={async () => (await saveIfNeeded()) && setFinishing(true)}>
                Finish / send on
              </Button>
            )}
          </>
        }
      />
      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: "wrap", gap: 1 }}>
        {visit.type === "emergency" && <Chip color="error" label="Emergency" />}
        {triage && <Chip color={triage.color} label={`Triage: ${triage.label}`} />}
        {patient.isUnknown && <Chip color="warning" variant="outlined" label="Details to complete" />}
        {!active && <Chip label={`Visit ${visit.status}`} />}
        <Chip variant="outlined" label={`Pays: ${visit.paymentMode}`} />
      </Stack>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={2}>
            <Card>
              <CardHeader
                title="My note"
                subheader={myNote ? `Last saved ${new Date(myNote.updatedAt).toLocaleTimeString()}` : "Not saved yet"}
                action={
                  can("clinical.notes.write") &&
                  active && (
                    <Button onClick={save} loading={saveNote.isPending} disabled={!dirty} variant={dirty ? "contained" : "text"}>
                      {dirty ? "Save note" : "Saved"}
                    </Button>
                  )
                }
              />
              <CardContent>
                <Stack spacing={2}>
                  {NOTE_FIELDS.map((f) => (
                    <TextField
                      key={f.key}
                      label={f.label}
                      placeholder={f.placeholder}
                      value={values[f.key]}
                      onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                      multiline
                      minRows={f.key === "subjective" || f.key === "objective" ? 3 : 2}
                      disabled={!active || !can("clinical.notes.write")}
                    />
                  ))}
                </Stack>
              </CardContent>
            </Card>

            <DiagnosesCard chart={chart} editable={active && can("clinical.diagnoses.write")} />
            <PrescriptionsCard chart={chart} editable={active} />
            <OrdersCard chart={chart} />
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2}>
            <TriageCard chart={chart} />
            {otherNotes.map((n) => (
              <Card key={n.id}>
                <CardHeader title={`Note by ${n.authorName ?? "someone"}`} subheader={new Date(n.updatedAt).toLocaleString()} />
                <CardContent>
                  {NOTE_FIELDS.filter((f) => n[f.key]).map((f) => (
                    <Box key={f.key} sx={{ mb: 1 }}>
                      <Typography variant="caption" color="text.secondary">
                        {f.label}
                      </Typography>
                      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                        {n[f.key]}
                      </Typography>
                    </Box>
                  ))}
                </CardContent>
              </Card>
            ))}
            <HistoryCard chart={chart} />
          </Stack>
        </Grid>
      </Grid>

      {ordering && (
        <OrderTestsDialog
          visitId={visit.id}
          paysCash={visit.paymentMode === "cash" && visit.type !== "emergency"}
          entryId={entryId}
          onClose={() => setOrdering(false)}
          onOrdered={(order, patientSent) => {
            setOrdering(false);
            notify(`Ordered — ${order.sentTo.length ? `patient goes to ${order.sentTo.join(" and ")}` : "done"}`);
            if (patientSent) navigate("/queue");
          }}
        />
      )}
      {finishing && entryId && (
        <CompleteDialog entry={{ id: entryId, patient }} onClose={() => setFinishing(false)} onDone={() => navigate("/queue")} />
      )}
      {admitting && (
        <AdmitDialog visitId={visit.id} onClose={() => setAdmitting(false)} onAdmitted={() => {
          setAdmitting(false);
          notify("Patient admitted to ward successfully");
        }} />
      )}
      {schedulingSurgery && (
        <ScheduleSurgeryDialog visit={visit} onClose={() => setSchedulingSurgery(false)} />
      )}
    </>
  );
};

const AdmitDialog = ({ visitId, onClose, onAdmitted }: { visitId: string; onClose: () => void; onAdmitted: () => void }) => {
  const wards = useWards();
  const admit = useAdmitPatient();
  const notify = useNotify();
  const [selectedBed, setSelectedBed] = useState<string>("");
  const [notes, setNotes] = useState("");

  const handleAdmit = async () => {
    try {
      await admit.mutateAsync({ visitId, bedId: selectedBed || undefined, notes });
      onAdmitted();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Admit to Ward</DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ mt: 1 }}>
          <TextField
            select
            label="Assign Bed (Optional)"
            slotProps={{ select: { native: true } }}
            value={selectedBed}
            onChange={(e) => setSelectedBed(e.target.value)}
            fullWidth
          >
            <option value="">-- No specific bed yet --</option>
            {wards.data?.map(w => (
              <optgroup label={w.name} key={w.id}>
                {w.beds.filter(b => b.status === "available").map(b => (
                  <option value={b.id} key={b.id}>{b.code}</option>
                ))}
              </optgroup>
            ))}
          </TextField>
          <TextField 
            label="Admission Notes / Instructions" 
            multiline 
            minRows={3} 
            value={notes} 
            onChange={(e) => setNotes(e.target.value)} 
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleAdmit} loading={admit.isPending}>
          Admit Patient
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ─── Diagnoses ───

const DiagnosesCard = ({ chart, editable }: { chart: Chart; editable: boolean }) => {
  const notify = useNotify();
  const { add, update, remove } = useDiagnosisMutations();
  const [text, setText] = useState("");
  const [certainty, setCertainty] = useState<DiagnosisCertainty>("provisional");
  const q = useDebounced(text, 250);
  const search = useDiagnosisSearch(q);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const pick = (value: DiagnosisCode | string | null) => {
    if (!value) return;
    const body = typeof value === "string" ? { title: value.trim() } : { code: value.code };
    if (typeof value === "string" && !value.trim()) return;
    run(async () => {
      await add.mutateAsync({ visitId: chart.visit.id, certainty, ...body });
      setText("");
    });
  };

  return (
    <Card>
      <CardHeader title="Diagnoses" subheader="ICD-10. Type a name or a code; if it isn't in the list, press Enter to add it as written." />
      <CardContent>
        {editable && (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 2 }}>
            <Autocomplete<DiagnosisCode, false, false, true>
              freeSolo
              sx={{ flexGrow: 1 }}
              options={q.trim().length >= 2 ? (search.data ?? []) : []}
              filterOptions={(x) => x}
              getOptionLabel={(o) => (typeof o === "string" ? o : `${o.code} ${o.title}`)}
              renderOption={(props, o) => (
                <li {...props} key={o.code}>
                  <Typography variant="body2">
                    <b>{o.code}</b> {o.title}
                  </Typography>
                </li>
              )}
              inputValue={text}
              onInputChange={(_e, v, reason) => reason !== "reset" && setText(v)}
              value={null}
              onChange={(_e, v) => pick(v)}
              loading={search.isFetching}
              renderInput={(params) => <TextField {...params} size="small" placeholder="e.g. malaria, pneumonia, B54" />}
            />
            <ToggleButtonGroup size="small" exclusive value={certainty} onChange={(_e, v) => v && setCertainty(v)}>
              <ToggleButton value="provisional">Provisional</ToggleButton>
              <ToggleButton value="confirmed">Confirmed</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        )}
        {chart.diagnoses.length === 0 ? (
          <Typography color="text.secondary">No diagnosis yet.</Typography>
        ) : (
          <Stack divider={<Divider />}>
            {chart.diagnoses.map((d) => (
              <Stack key={d.id} direction="row" spacing={1} sx={{ py: 1, alignItems: "center" }}>
                <Tooltip title={d.isPrimary ? "Main diagnosis" : "Make this the main diagnosis"}>
                  <span>
                    <IconButton
                      size="small"
                      disabled={!editable || d.isPrimary}
                      onClick={() => run(() => update.mutateAsync({ id: d.id, isPrimary: true }))}
                    >
                      {d.isPrimary ? <StarIcon color="primary" /> : <StarBorderIcon />}
                    </IconButton>
                  </span>
                </Tooltip>
                <Box sx={{ flexGrow: 1 }}>
                  <Typography sx={{ fontWeight: d.isPrimary ? 700 : 400 }}>
                    {d.code && <b>{d.code} </b>}
                    {d.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {d.diagnosedByName}
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  variant={d.certainty === "confirmed" ? "filled" : "outlined"}
                  label={d.certainty === "confirmed" ? "Confirmed" : "Provisional"}
                  onClick={
                    editable
                      ? () =>
                          run(() =>
                            update.mutateAsync({
                              id: d.id,
                              certainty: d.certainty === "confirmed" ? "provisional" : "confirmed",
                            }),
                          )
                      : undefined
                  }
                />
                {editable && (
                  <Tooltip title="Remove (entered in error)">
                    <IconButton size="small" onClick={() => run(() => remove.mutateAsync(d.id))}>
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
            ))}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
};

// ─── Prescriptions ───

const PrescriptionsCard = ({ chart, editable }: { chart: Chart; editable: boolean }) => {
  const { data: orders = [] } = useVisitMedicationOrders(chart.visit.id);
  const [prescribing, setPrescribing] = useState(false);

  return (
    <>
      <Card>
        <CardHeader 
          title="Prescriptions & Medications" 
          action={
            editable && (
              <Button size="small" variant="outlined" onClick={() => setPrescribing(true)}>
                New Prescription
              </Button>
            )
          } 
        />
        <CardContent>
          {orders.length === 0 ? (
            <Typography color="text.secondary">No medications prescribed yet.</Typography>
          ) : (
            <Stack spacing={2} divider={<Divider />}>
              {orders.map((o) => (
                <Box key={o.id}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography sx={{ fontWeight: 600 }}>{o.medication.name} {o.medication.strength}</Typography>
                    <Chip size="small" color={o.status === "active" ? "success" : "default"} label={o.status} />
                  </Stack>
                  <Typography variant="body2">
                    {o.dosage} {o.route} {o.frequency} {o.durationDays ? `for ${o.durationDays} days` : ""}
                  </Typography>
                  {o.instructions && (
                    <Typography variant="body2" color="text.secondary">
                      Sig: {o.instructions}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    Prescribed on {new Date(o.prescribedAt).toLocaleString()}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>
      
      {prescribing && (
        <PrescribeDialog visitId={chart.visit.id} onClose={() => setPrescribing(false)} />
      )}
    </>
  );
};

const PrescribeDialog = ({ visitId, onClose }: { visitId: string; onClose: () => void }) => {
  const { data: meds = [] } = useMedications();
  const create = useCreateMedicationOrder();
  const notify = useNotify();

  const [medId, setMedId] = useState("");
  const [dosage, setDosage] = useState("");
  const [route, setRoute] = useState("PO");
  const [frequency, setFrequency] = useState("BID");
  const [durationDays, setDurationDays] = useState("");
  const [instructions, setInstructions] = useState("");

  const submit = async () => {
    if (!medId || !dosage || !route || !frequency) return;
    try {
      await create.mutateAsync({
        visitId,
        medicationId: medId,
        dosage,
        route,
        frequency,
        durationDays: durationDays ? parseInt(durationDays) : undefined,
        instructions
      });
      notify("Prescription added");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>New Prescription</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            select
            label="Medication"
            slotProps={{ select: { native: true } }}
            value={medId}
            onChange={(e) => setMedId(e.target.value)}
            fullWidth
          >
            <option value=""></option>
            {meds.map(m => (
              <option value={m.id} key={m.id}>{m.name} {m.strength} ({m.form})</option>
            ))}
          </TextField>
          <Stack direction="row" spacing={2}>
            <TextField label="Dosage (e.g. 1 tab, 500mg)" value={dosage} onChange={(e) => setDosage(e.target.value)} fullWidth />
            <TextField select label="Route" slotProps={{ select: { native: true } }} value={route} onChange={(e) => setRoute(e.target.value)} fullWidth>
              <option value="PO">PO (Oral)</option>
              <option value="IV">IV (Intravenous)</option>
              <option value="IM">IM (Intramuscular)</option>
              <option value="SC">SC (Subcutaneous)</option>
              <option value="Topical">Topical</option>
            </TextField>
          </Stack>
          <Stack direction="row" spacing={2}>
            <TextField select label="Frequency" slotProps={{ select: { native: true } }} value={frequency} onChange={(e) => setFrequency(e.target.value)} fullWidth>
              <option value="QD">QD (Once a day)</option>
              <option value="BID">BID (Twice a day)</option>
              <option value="TID">TID (Three times a day)</option>
              <option value="QID">QID (Four times a day)</option>
              <option value="Q8H">Q8H (Every 8 hours)</option>
              <option value="PRN">PRN (As needed)</option>
              <option value="STAT">STAT (Immediately)</option>
            </TextField>
            <TextField label="Duration (Days)" type="number" value={durationDays} onChange={(e) => setDurationDays(e.target.value)} fullWidth />
          </Stack>
          <TextField label="Instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} fullWidth multiline minRows={2} placeholder="e.g. take after meals" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={create.isPending}>Prescribe</Button>
      </DialogActions>
    </Dialog>
  );
};

// ─── Orders and results ───

const OrdersCard = ({ chart }: { chart: Chart }) => {
  const notify = useNotify();
  const { can } = useAuth();
  const { cancel } = useItemActions();
  const [cancelling, setCancelling] = useState<OrderItemView | null>(null);
  const [reason, setReason] = useState("");
  const startCancel = (item: OrderItemView) => {
    setReason("");
    setCancelling(item);
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    try {
      await cancel.mutateAsync({
        id: cancelling.id,
        reason: reason.trim() || "Cancelled by doctor",
      });
      notify(`${cancelling.test.name} cancelled`);
      setCancelling(null);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Card>
      <CardHeader title="Lab & imaging" subheader="Results appear here once the lab / radiology releases them." />
      <CardContent>
        {chart.orders.length === 0 ? (
          <Typography color="text.secondary">Nothing ordered in this visit.</Typography>
        ) : (
          <Stack spacing={2} divider={<Divider />}>
            {chart.orders.map((o) => (
              <Box key={o.id}>
                <Typography variant="body2" color="text.secondary">
                  {new Date(o.createdAt).toLocaleString()} · {o.orderedByName}
                  {o.priority === "urgent" && " · URGENT"}
                  {o.clinicalNote && ` · ${o.clinicalNote}`}
                </Typography>
                {o.items.map((i) => (
                  <Box key={i.id} sx={{ mt: 1.5 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                      <Typography sx={{ fontWeight: 600 }}>{i.test.name}</Typography>
                      <Chip size="small" color={ITEM_STATUS[i.status].color} label={ITEM_STATUS[i.status].label} />
                      {i.awaitingPayment && i.status === "ordered" && <Chip size="small" color="warning" label="Not paid yet" />}
                      {i.charge?.amountMinor != null && i.charge.currency && i.charge.status !== "cancelled" && (
                        <Typography variant="caption" color="text.secondary">
                          {formatMoney(i.charge.amountMinor, i.charge.currency)}
                        </Typography>
                      )}
                      <Box sx={{ flexGrow: 1 }} />
                      {can("clinical.orders.cancel") &&
                        chart.visit.status === "active" &&
                        (i.status === "ordered" || i.status === "collected") && (
                          <Button size="small" color="error" onClick={() => startCancel(i)}>
                            Cancel
                          </Button>
                        )}
                    </Stack>
                    {i.status === "cancelled" && i.cancelReason && (
                      <Typography variant="caption" color="text.secondary">
                        {i.cancelReason}
                      </Typography>
                    )}
                    {i.status === "verified" && (
                      <ResultsView
                        parameters={i.test.parameters}
                        results={i.results}
                        flags={i.flags}
                        comment={i.resultComment}
                        findings={i.findings}
                        impression={i.impression}
                      />
                    )}
                  </Box>
                ))}
              </Box>
            ))}
          </Stack>
        )}
      </CardContent>

      <Dialog open={!!cancelling} onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Cancel {cancelling?.test.name}?</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {cancelling?.charge?.status === "paid" && (
              <Alert severity="warning">This test is already paid. The cashier will need to refund it.</Alert>
            )}
            <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelling(null)}>Keep</Button>
          <Button color="error" variant="contained" onClick={confirmCancel} loading={cancel.isPending}>
            Cancel test
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

// ─── Side panels ───

const TriageCard = ({ chart }: { chart: Chart }) => {
  const t = chart.triage;
  const v = t?.vitalSigns;
  const rows = v
    ? [
        ["Temperature", v.temperatureC, "°C"],
        ["Pulse", v.pulse, "/min"],
        ["Resp. rate", v.respiratoryRate, "/min"],
        ["BP", v.systolic && v.diastolic ? `${v.systolic}/${v.diastolic}` : null, "mmHg"],
        ["SpO₂", v.spo2, "%"],
        ["Weight", v.weightKg, "kg"],
        ["Height", v.heightCm, "cm"],
        ["Pain", v.painScore, "/10"],
      ].filter(([, value]) => value != null)
    : [];
  return (
    <Card>
      <CardHeader title="Triage & vital signs" subheader={t ? new Date(t.assessedAt).toLocaleString() : undefined} />
      <CardContent>
        {!t ? (
          <Typography color="text.secondary">Not triaged.</Typography>
        ) : (
          <>
            {t.chiefComplaint && (
              <Typography sx={{ mb: 1 }}>
                <b>Complaint:</b> {t.chiefComplaint}
              </Typography>
            )}
            <Grid container spacing={1}>
              {rows.map(([label, value, unit]) => (
                <Grid key={label as string} size={6}>
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>
                    {value} {unit}
                  </Typography>
                </Grid>
              ))}
            </Grid>
            {t.notes && (
              <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>
                {t.notes}
              </Typography>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

const HistoryCard = ({ chart }: { chart: Chart }) => (
  <Card>
    <CardHeader title="Previous visits" />
    <CardContent>
      {chart.history.length === 0 ? (
        <Typography color="text.secondary">First visit.</Typography>
      ) : (
        <Stack spacing={1.5}>
          {chart.history.map((h) => (
            <Box key={h.id}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {new Date(h.startedAt).toLocaleDateString()} {h.type === "emergency" && "· Emergency"}
              </Typography>
              {h.diagnoses.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No diagnosis recorded
                </Typography>
              ) : (
                h.diagnoses.map((d) => (
                  <Typography key={d.id} variant="body2">
                    {d.code && <b>{d.code} </b>}
                    {d.title}
                    {d.certainty === "provisional" && " (provisional)"}
                  </Typography>
                ))
              )}
            </Box>
          ))}
        </Stack>
      )}
    </CardContent>
  </Card>
);

const ScheduleSurgeryDialog = ({ visit, onClose }: { visit: any; onClose: () => void }) => {
  const { data: theatres = [] } = useTheatres();
  const schedule = useScheduleSurgery();
  const notify = useNotify();

  const [theatreId, setTheatreId] = useState("");
  const [time, setTime] = useState("");
  const [proc, setProc] = useState("");

  const submit = async () => {
    if (!theatreId || !time) return;
    try {
      await schedule.mutateAsync({
        visitId: visit.id,
        theatreId,
        scheduledTime: new Date(time).toISOString(),
        preOpDiagnosis: "",
        operationPerformed: proc
      });
      notify("Surgery scheduled successfully!");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Schedule Surgery</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            select
            label="Operating Theatre"
            slotProps={{ select: { native: true } }}
            value={theatreId}
            onChange={(e) => setTheatreId(e.target.value)}
            fullWidth
          >
            <option value=""></option>
            {theatres.map(t => (
              <option value={t.id} key={t.id}>{t.name}</option>
            ))}
          </TextField>
          <TextField
            type="datetime-local"
            label="Scheduled Date & Time"
            value={time}
            onChange={e => setTime(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            fullWidth
          />
          <TextField
            label="Planned Procedure"
            value={proc}
            onChange={e => setProc(e.target.value)}
            fullWidth
            placeholder="e.g. Appendectomy"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="error" onClick={submit} loading={schedule.isPending}>Schedule</Button>
      </DialogActions>
    </Dialog>
  );
};
