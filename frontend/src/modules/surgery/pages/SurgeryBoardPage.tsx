import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, Table, TableBody, TableCell, TableHead, TableRow, Chip } from "@mui/material";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { useSurgeries, useTheatres, useUpdateSurgeryStatus, useCreateTheatre } from "../surgery.api";

export const SurgeryBoardPage = () => {
  const { location, can } = useAuth();
  const surgeriesQuery = useSurgeries();
  const theatresQuery = useTheatres();
  const isPending = surgeriesQuery.isPending || theatresQuery.isPending;
  const error = surgeriesQuery.error ?? theatresQuery.error;
  const surgeries = surgeriesQuery.data ?? [];
  // Moving an operation along is for the theatre team (the server checks the same privileges).
  const canUpdate = can("surgery.notes.write") || can("surgery.anesthesia.write") || can("surgery.schedule");

  const [addingTheatre, setAddingTheatre] = useState(false);
  
  const updateStatus = useUpdateSurgeryStatus();
  const notify = useNotify();

  if (!location) return <Alert severity="info">Choose a location to view the Surgery Board.</Alert>;

  const handleUpdate = async (id: string, newStatus: string) => {
    try {
      await updateStatus.mutateAsync({ id, status: newStatus });
      notify(`Status updated to ${newStatus}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const statusColor = (s: string) => {
    if (s === "scheduled") return "default";
    if (s === "in_progress") return "primary";
    if (s === "recovery") return "warning";
    if (s === "completed") return "success";
    if (s === "cancelled") return "error";
    return "default";
  };

  return (
    <>
      <PageHeader
        title={`Operating Theatres (Surgery Board) — ${location.name}`}
        subtitle="Manage surgical schedules, tracking, and operating theatre availability."
        actions={
          can("surgery.theatres.manage") && (
            <Button variant="outlined" onClick={() => setAddingTheatre(true)}>
              Add Theatre
            </Button>
          )
        }
      />
      
      <Stack spacing={3}>
        <Card>
          <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="h6" sx={{ fontWeight: 600 }}>Surgery Schedule</Typography>
          </Box>
          <CardContent sx={{ p: 0 }}>
            {isPending ? <Loading /> : error ? <LoadError error={error} /> : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Date / Time</TableCell>
                    <TableCell>Theatre</TableCell>
                    <TableCell>Patient</TableCell>
                    <TableCell>Procedure</TableCell>
                    <TableCell>Surgeon</TableCell>
                    <TableCell align="center">Status</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {surgeries.length === 0 && (
                    <TableRow><TableCell colSpan={7} align="center">No surgeries scheduled.</TableCell></TableRow>
                  )}
                  {surgeries.map(surgery => (
                    <TableRow key={surgery.id}>
                      <TableCell sx={{ fontWeight: 600 }}>{new Date(surgery.scheduledTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</TableCell>
                      <TableCell>{surgery.theatre.name}</TableCell>
                      <TableCell>{surgery.patient.givenName} {surgery.patient.familyName}</TableCell>
                      <TableCell>{surgery.preOpDiagnosis || surgery.operationPerformed || "Not specified"}</TableCell>
                      <TableCell>{surgery.primarySurgeon?.givenName || "Unassigned"}</TableCell>
                      <TableCell align="center">
                        <Chip size="small" color={statusColor(surgery.status) as any} label={surgery.status.replace("_", " ")} />
                      </TableCell>
                      <TableCell align="right">
                        {canUpdate && (
                        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                          {surgery.status === "scheduled" && (
                            <Button size="small" variant="outlined" onClick={() => handleUpdate(surgery.id, "in_progress")}>Start</Button>
                          )}
                          {surgery.status === "in_progress" && (
                            <Button size="small" color="warning" variant="outlined" onClick={() => handleUpdate(surgery.id, "recovery")}>To Recovery</Button>
                          )}
                          {surgery.status === "recovery" && (
                            <Button size="small" color="success" variant="contained" onClick={() => handleUpdate(surgery.id, "completed")}>Complete</Button>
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
      </Stack>

      {addingTheatre && <AddTheatreDialog onClose={() => setAddingTheatre(false)} />}
    </>
  );
};

const AddTheatreDialog = ({ onClose }: { onClose: () => void }) => {
  const [name, setName] = useState("");
  const create = useCreateTheatre();
  const notify = useNotify();

  const submit = async () => {
    if (!name) return;
    try {
      await create.mutateAsync({ name });
      notify("Operating Theatre created!");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Add Operating Theatre</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Theatre Name (e.g. OR-1)" value={name} onChange={e => setName(e.target.value)} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={create.isPending}>Save</Button>
      </DialogActions>
    </Dialog>
  );
};
