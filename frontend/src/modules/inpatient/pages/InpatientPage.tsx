import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Grid, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { Link } from "react-router";
import type { Bed, Ward } from "../inpatient.api";
import { useDischargePatient, useWards, useUpdateBedStatus } from "../inpatient.api";
import { usePatientMedicationOrders, useAdministerMedication } from "../../pharmacy/pharmacy.api";
import HotelIcon from '@mui/icons-material/Hotel';

export const InpatientPage = () => {
  const { location, locations } = useAuth();
  const wards = useWards();

  if (!location) {
    return (
      <Alert severity="info" action={locations.length > 0 ? <Button color="inherit" size="small" component={Link} to="/select-location">Choose Location</Button> : undefined}>
        You must choose a location (facility) to view the Bed Board.
      </Alert>
    );
  }

  return (
    <>
      <PageHeader
        title={`Bed Board — ${location.name}`}
        subtitle="Manage inpatient wards, beds, admissions, and discharges."
      />

      {wards.isPending ? (
        <Loading />
      ) : wards.isError ? (
        <LoadError error={wards.error} onRetry={() => wards.refetch()} />
      ) : (
        <Stack spacing={3}>
          {wards.isFetching && <LinearProgress />}
          {wards.data.map((ward) => (
            <WardCard key={ward.id} ward={ward} />
          ))}
          {wards.data.length === 0 && (
            <Card>
              <Typography color="text.secondary" sx={{ p: 6, textAlign: "center" }}>
                No active wards found in this facility.
              </Typography>
            </Card>
          )}
        </Stack>
      )}
    </>
  );
};

const WardCard = ({ ward }: { ward: Ward }) => {
  const [selectedBed, setSelectedBed] = useState<Bed | null>(null);

  return (
    <Card>
      <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
        <Typography variant="h6" sx={{ fontWeight: 600 }}>{ward.name}</Typography>
        {ward.description && <Typography variant="body2" color="text.secondary">{ward.description}</Typography>}
      </Box>
      <CardContent>
        <Grid container spacing={2}>
          {ward.beds.map((bed) => {
            const activeAdmission = bed.admissions?.find((a) => !a.dischargedAt);
            const patientName = activeAdmission?.patient ? `${activeAdmission.patient.givenName} ${activeAdmission.patient.familyName}` : "Empty";
            
            return (
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3 }} key={bed.id}>
                <Card 
                  variant="outlined" 
                  sx={(t) => ({
                    cursor: "pointer",
                    "&:hover": { borderColor: "primary.main" },
                    // A light tint of the status colour; works in both light and dark mode.
                    bgcolor:
                      bed.status === "available"
                        ? `rgba(${t.vars!.palette.success.mainChannel} / 0.12)`
                        : bed.status === "occupied"
                          ? `rgba(${t.vars!.palette.error.mainChannel} / 0.12)`
                          : "background.paper",
                  })}
                  onClick={() => setSelectedBed(bed)}
                >
                  <Box sx={{ p: 2, display: "flex", alignItems: "center", gap: 1 }}>
                    <HotelIcon color={bed.status === "available" ? "success" : (bed.status === "occupied" ? "error" : "disabled")} />
                    <Box sx={{ flexGrow: 1, overflow: "hidden" }}>
                      <Typography sx={{ fontWeight: 600 }} noWrap>{bed.code}</Typography>
                      <Typography variant="caption" noWrap sx={{ display: "block", color: "text.secondary" }}>
                        {bed.status === "occupied" ? patientName : bed.status.toUpperCase()}
                      </Typography>
                    </Box>
                  </Box>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      </CardContent>

      {selectedBed && (
        <BedActionDialog bed={selectedBed} onClose={() => setSelectedBed(null)} />
      )}
    </Card>
  );
};

const BedActionDialog = ({ bed, onClose }: { bed: Bed; onClose: () => void }) => {
  const notify = useNotify();
  const discharge = useDischargePatient();
  const updateStatus = useUpdateBedStatus();
  const activeAdmission = bed.admissions?.find((a) => !a.dischargedAt);
  const [notes, setNotes] = useState("");

  const handleDischarge = async () => {
    if (!activeAdmission) return;
    try {
      await discharge.mutateAsync({ id: activeAdmission.id, input: { notes } });
      notify("Patient discharged successfully");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const handleMarkClean = async () => {
    try {
      await updateStatus.mutateAsync({ id: bed.id, status: "available" });
      notify("Bed marked as available");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const { data: orders = [] } = usePatientMedicationOrders(activeAdmission?.patientId ?? "");
  const administer = useAdministerMedication();

  const handleAdminister = async (orderId: string, scheduledTime: string, status: "given" | "missed" | "refused") => {
    try {
      await administer.mutateAsync({ orderId, scheduledTime, status });
      notify(`Medication marked as ${status}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Bed {bed.code} ({bed.status})</DialogTitle>
      <DialogContent>
        {activeAdmission ? (
          <Stack spacing={3} sx={{ mt: 1 }}>
            <Typography>
              Patient: <b>{activeAdmission.patient?.givenName} {activeAdmission.patient?.familyName}</b>
            </Typography>
            
            {/* MAR Section */}
            <Card variant="outlined">
              <Box sx={{ p: 2, bgcolor: "action.hover", borderBottom: "1px solid", borderColor: "divider" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Medication Administration Record</Typography>
              </Box>
              <CardContent>
                {orders.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No active medications.</Typography>
                ) : (
                  <Stack spacing={2}>
                    {orders.map(o => (
                      <Box key={o.id}>
                        <Typography sx={{ fontWeight: 600 }}>{o.medication.name} {o.medication.strength}</Typography>
                        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mb: 1 }}>
                          {o.dosage} {o.route} {o.frequency}
                        </Typography>
                        <Stack spacing={1}>
                          {o.administrations.map(a => (
                            <Stack key={a.id} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                              <Typography variant="caption" sx={{ width: 120 }}>
                                {new Date(a.scheduledTime).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                              </Typography>
                              {a.status === "scheduled" ? (
                                <>
                                  <Button size="small" variant="outlined" color="success" onClick={() => handleAdminister(o.id, a.scheduledTime, "given")}>Give</Button>
                                  <Button size="small" variant="outlined" color="error" onClick={() => handleAdminister(o.id, a.scheduledTime, "refused")}>Refused</Button>
                                </>
                              ) : (
                                <Typography variant="caption" sx={{ fontWeight: 600, color: a.status === "given" ? "success.main" : "error.main" }}>
                                  {a.status.toUpperCase()}
                                </Typography>
                              )}
                            </Stack>
                          ))}
                        </Stack>
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>

            <TextField 
              label="Discharge Notes" 
              multiline 
              minRows={3} 
              value={notes} 
              onChange={(e) => setNotes(e.target.value)} 
              fullWidth
            />
          </Stack>
        ) : (
          <Typography sx={{ mt: 1 }}>
            This bed is currently <b>{bed.status}</b>.
            {bed.status === "available" && " To admit a patient, open the patient's consultation chart and assign them to this bed."}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        {bed.status === "cleaning" && (
          <Button 
            color="primary" 
            variant="contained" 
            loading={updateStatus.isPending}
            onClick={handleMarkClean}
          >
            Mark as Available
          </Button>
        )}
        {activeAdmission && (
          <Button 
            color="error" 
            variant="contained" 
            loading={discharge.isPending}
            onClick={handleDischarge}
          >
            Discharge Patient
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
