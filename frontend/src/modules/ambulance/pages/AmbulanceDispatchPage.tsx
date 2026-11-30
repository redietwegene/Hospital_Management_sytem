import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, Table, TableBody, TableCell, TableHead, TableRow, Chip, Grid } from "@mui/material";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { useAmbulances, useCreateAmbulance, useDispatches, useDispatchAmbulance, useUpdateDispatchStatus } from "../ambulance.api";
import { useStaff } from "../../users/users.api";
import LocalShippingIcon from '@mui/icons-material/LocalShipping';

export const AmbulanceDispatchPage = () => {
  const { location, can } = useAuth();
  const canDispatch = can("ambulance.dispatch");
  const vehiclesQuery = useAmbulances();
  const dispatchesQuery = useDispatches();
  
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [dispatching, setDispatching] = useState<string | null>(null);

  const updateStatus = useUpdateDispatchStatus();
  const notify = useNotify();

  if (!location) return <Alert severity="info">Choose a location to view Ambulance Dispatch.</Alert>;

  const handleUpdate = async (id: string, newStatus: string) => {
    try {
      await updateStatus.mutateAsync({ id, status: newStatus });
      notify(`Status updated to ${newStatus}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const statusColor = (s: string) => {
    if (s === "en_route") return "primary";
    if (s === "arrived") return "warning";
    if (s === "completed") return "success";
    if (s === "cancelled") return "error";
    return "default";
  };

  return (
    <>
      <PageHeader
        title={`Ambulance Dispatch — ${location.name}`}
        subtitle="Manage the fleet and track emergency dispatches."
        actions={
          can("ambulance.fleet.manage") && (
            <Button variant="outlined" onClick={() => setAddingVehicle(true)}>
              Add Ambulance
            </Button>
          )
        }
      />

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Card>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider", display: "flex", alignItems: "center", gap: 1 }}>
              <LocalShippingIcon />
              <Typography variant="h6" sx={{ fontWeight: 600 }}>Fleet</Typography>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {vehiclesQuery.isPending ? <Loading /> : vehiclesQuery.isError ? <LoadError error={vehiclesQuery.error} /> : (
                <Table>
                  <TableBody>
                    {vehiclesQuery.data.length === 0 && (
                      <TableRow><TableCell align="center">No ambulances in fleet.</TableCell></TableRow>
                    )}
                    {vehiclesQuery.data.map(v => (
                      <TableRow key={v.id}>
                        <TableCell sx={{ fontWeight: 600 }}>{v.vehicleNumber} <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{v.model}</Typography></TableCell>
                        <TableCell align="right">
                          {v.status === "available" && canDispatch ? (
                            <Button size="small" variant="contained" color="error" onClick={() => setDispatching(v.id)}>Dispatch</Button>
                          ) : (
                            <Chip size="small" label={v.status} color={v.status === "dispatched" ? "warning" : "default"} />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 8 }}>
          <Card>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>Active Dispatches</Typography>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {dispatchesQuery.isPending ? <Loading /> : dispatchesQuery.isError ? <LoadError error={dispatchesQuery.error} /> : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Time</TableCell>
                      <TableCell>Ambulance</TableCell>
                      <TableCell>Location & Details</TableCell>
                      <TableCell align="center">Status</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {dispatchesQuery.data.length === 0 && (
                      <TableRow><TableCell colSpan={5} align="center">No recent dispatches.</TableCell></TableRow>
                    )}
                    {dispatchesQuery.data.map(d => (
                      <TableRow key={d.id}>
                        <TableCell>{new Date(d.dispatchTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{d.ambulance.vehicleNumber}</TableCell>
                        <TableCell>
                          {d.pickupLocation}
                          {(d.patientName || d.emergencyDetails) && (
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                              {[d.patientName, d.emergencyDetails].filter(Boolean).join(" - ")}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <Chip size="small" color={statusColor(d.status) as any} label={d.status.replace("_", " ")} />
                        </TableCell>
                        <TableCell align="right">
                          {canDispatch && (
                            <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                              {d.status === "en_route" && (
                                <Button size="small" color="warning" variant="outlined" onClick={() => handleUpdate(d.id, "arrived")}>Arrived</Button>
                              )}
                              {d.status === "arrived" && (
                                <Button size="small" color="success" variant="contained" onClick={() => handleUpdate(d.id, "completed")}>Complete</Button>
                              )}
                              {(d.status === "en_route" || d.status === "arrived") && (
                                <Button size="small" color="inherit" onClick={() => handleUpdate(d.id, "cancelled")}>Cancel</Button>
                              )}
                            </Stack>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {addingVehicle && <AddAmbulanceDialog onClose={() => setAddingVehicle(false)} />}
      {dispatching && <DispatchDialog ambulanceId={dispatching} onClose={() => setDispatching(null)} />}
    </>
  );
};

const AddAmbulanceDialog = ({ onClose }: { onClose: () => void }) => {
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [model, setModel] = useState("");
  const create = useCreateAmbulance();
  const notify = useNotify();

  const submit = async () => {
    if (!vehicleNumber) return;
    try {
      await create.mutateAsync({ vehicleNumber, model });
      notify("Ambulance added to fleet");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Add Ambulance</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Vehicle Plate / Number" value={vehicleNumber} onChange={e => setVehicleNumber(e.target.value)} fullWidth />
          <TextField label="Model (e.g. Ford Transit)" value={model} onChange={e => setModel(e.target.value)} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={create.isPending}>Save</Button>
      </DialogActions>
    </Dialog>
  );
};

const DispatchDialog = ({ ambulanceId, onClose }: { ambulanceId: string; onClose: () => void }) => {
  const { can } = useAuth();
  // Picking a driver needs the staff list, which only users.read may see.
  const canPickDriver = can("users.read");
  const { data: staffList = { data: [] } } = useStaff({ page: 1, pageSize: 100, status: "active" }, canPickDriver);
  const dispatch = useDispatchAmbulance();
  const notify = useNotify();

  const [driverId, setDriverId] = useState("");
  const [location, setLocation] = useState("");
  const [patient, setPatient] = useState("");
  const [details, setDetails] = useState("");

  const submit = async () => {
    if (!location) return;
    try {
      await dispatch.mutateAsync({
        ambulanceId,
        driverId: driverId || undefined,
        pickupLocation: location,
        patientName: patient || undefined,
        emergencyDetails: details || undefined,
      });
      notify("Ambulance dispatched!");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Dispatch Ambulance</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {canPickDriver && (
            <TextField select label="Driver (Optional)" slotProps={{ select: { native: true } }} value={driverId} onChange={(e) => setDriverId(e.target.value)} fullWidth>
              <option value=""></option>
              {staffList.data.map((u) => (
                <option value={u.id} key={u.id}>{u.givenName} {u.familyName}</option>
              ))}
            </TextField>
          )}
          <TextField label="Pickup Location *" value={location} onChange={e => setLocation(e.target.value)} fullWidth />
          <TextField label="Patient Name / Alias" value={patient} onChange={e => setPatient(e.target.value)} fullWidth />
          <TextField label="Emergency Details" value={details} onChange={e => setDetails(e.target.value)} multiline minRows={2} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="error" onClick={submit} loading={dispatch.isPending}>Dispatch Now</Button>
      </DialogActions>
    </Dialog>
  );
};
