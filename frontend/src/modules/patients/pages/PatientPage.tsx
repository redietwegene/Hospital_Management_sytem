import EditIcon from "@mui/icons-material/Edit";
import LoginIcon from "@mui/icons-material/Login";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { CheckInDialog } from "../../registration/components/CheckInDialog";
import { triageInfo } from "../../registration/registration.api";
import { serviceLabel } from "../../settings/location-services";
import { seesMoney } from "../../../utils/money";
import { VisitBillDialog } from "../../billing/components/VisitBillDialog";
import { PatientFormDialog } from "../components/PatientFormDialog";
import { ageLabel, fullName, sexLabel, usePatient, usePatientVisits } from "../patients.api";

const Field = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <Box>
    <Typography variant="caption" color="textSecondary">
      {label}
    </Typography>
    <Typography variant="body2">{value || "—"}</Typography>
  </Box>
);

const VISIT_STATUS = { active: "Open", completed: "Completed", cancelled: "Cancelled" };

export const PatientPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can, location, user } = useAuth();
  const billing = seesMoney(user?.permissions);
  const [billFor, setBillFor] = useState<string | null>(null);
  const patient = usePatient(id);
  const visits = usePatientVisits(id);
  const [editing, setEditing] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  if (patient.isPending) return <Loading />;
  if (patient.isError) return <LoadError error={patient.error} onRetry={() => patient.refetch()} />;
  const p = patient.data;
  const activeVisit = visits.data?.find((v) => v.status === "active");

  return (
    <>
      <PageHeader
        title={fullName(p)}
        subtitle={
          <>
            <Box component="span" sx={{ fontFamily: "monospace" }}>
              {p.mrn}
            </Box>{" "}
            · {ageLabel(p)} · {sexLabel(p.sex)} · {p.phone}
          </>
        }
        actions={
          <>
            {can("patients.update") && (
              <Button startIcon={<EditIcon />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            {can("registration.check_in") && location && !activeVisit && (
              <Button variant="contained" startIcon={<LoginIcon />} onClick={() => setCheckingIn(true)}>
                Check in
              </Button>
            )}
          </>
        }
      />

      {p.isUnknown && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={
            can("patients.update") && (
              <Button color="inherit" size="small" onClick={() => setEditing(true)}>
                Complete details
              </Button>
            )
          }
        >
          Temporary emergency record — name and phone still need to be completed.
        </Alert>
      )}
      {activeVisit && (
        <Card sx={{ mb: 2, borderColor: "text.primary" }}>
          <CardContent>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Typography sx={{ fontWeight: 700 }}>Open visit</Typography>
              <Typography variant="body2" color="textSecondary">
                since {new Date(activeVisit.startedAt).toLocaleString()}
              </Typography>
              {triageInfo(activeVisit.triageCategory) && (
                <Chip size="small" color={triageInfo(activeVisit.triageCategory)!.color} label={triageInfo(activeVisit.triageCategory)!.label} />
              )}
            </Stack>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1 }}>
              {activeVisit.queueEntries.map((e) => (
                <Chip
                  key={e.id}
                  size="small"
                  variant={e.status === "completed" ? "outlined" : "filled"}
                  label={`${e.location.name} — ${serviceLabel(e.service)}: ${e.status.replace("_", " ")}`}
                />
              ))}
            </Box>
            {activeVisit.queueEntries.some((e) => e.awaitingPayment && (e.status === "waiting" || e.status === "called")) && (
              <Alert
                severity="warning"
                sx={{ mt: 2 }}
                action={
                  can("billing.payments.collect") && (
                    <Button color="inherit" size="small" onClick={() => navigate(`/cashier?visit=${activeVisit.id}`)}>
                      Take payment
                    </Button>
                  )
                }
              >
                Next: pay at Cashier
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={2}>
            <Card>
              <CardHeader title="Details" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                  <Field label="Date of birth" value={p.birthDate ? `${p.birthDate}${p.birthDateEstimated ? " (estimated)" : ""}` : null} />
                  <Field label="Email" value={p.email} />
                  <Field label="Address" value={[p.addressLine, p.city, p.region, p.country].filter(Boolean).join(", ")} />
                  <Field label="Occupation" value={p.occupation} />
                  {p.identifiers.map((i) => (
                    <Field key={i.id} label={i.type.name} value={i.value} />
                  ))}
                </Box>
                {p.notes && (
                  <Box sx={{ mt: 2 }}>
                    <Field label="Notes" value={p.notes} />
                  </Box>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader title="Emergency contacts" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                {p.contacts.length === 0 ? (
                  <Typography variant="body2" color="textSecondary">
                    None recorded.
                  </Typography>
                ) : (
                  p.contacts.map((c) => (
                    <Typography key={c.id} variant="body2">
                      <strong>{c.name}</strong>
                      {c.relationship && ` (${c.relationship})`}
                      {c.phone && ` · ${c.phone}`}
                    </Typography>
                  ))
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card>
            <CardHeader title="Visits" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
            {visits.isPending ? (
              <Loading />
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Triage</TableCell>
                      <TableCell>Path</TableCell>
                      <TableCell>Status</TableCell>
                      {billing && <TableCell />}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {visits.data?.map((v) => {
                      const triage = triageInfo(v.triageCategory);
                      return (
                        <TableRow key={v.id}>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(v.startedAt).toLocaleDateString()}</TableCell>
                          <TableCell>{v.type === "emergency" ? "Emergency" : v.type === "inpatient" ? "Inpatient" : "Outpatient"}</TableCell>
                          <TableCell>{triage ? <Chip size="small" color={triage.color} label={triage.label} /> : "—"}</TableCell>
                          <TableCell>{v.queueEntries.map((e) => e.location.name).join(" → ") || "—"}</TableCell>
                          <TableCell>{VISIT_STATUS[v.status]}</TableCell>
                          {billing && (
                            <TableCell align="right">
                              <Button size="small" onClick={() => setBillFor(v.id)}>
                                Bill
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                    {visits.data?.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={billing ? 6 : 5} align="center" sx={{ color: "text.secondary", py: 4 }}>
                          No visits yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        </Grid>
      </Grid>

      {editing && (
        <PatientFormDialog patient={p} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />
      )}
      {billFor && <VisitBillDialog visitId={billFor} onClose={() => setBillFor(null)} />}
      {checkingIn && <CheckInDialog patient={p} onClose={() => setCheckingIn(false)} />}
    </>
  );
};
