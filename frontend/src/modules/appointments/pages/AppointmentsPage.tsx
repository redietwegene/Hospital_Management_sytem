import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, Chip, Grid } from "@mui/material";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { type Appointment, useAppointments, useCreateAppointment, useUpdateAppointmentStatus } from "../appointments.api";
import { ArrivalDialog } from "../components/ArrivalDialog";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';

export const AppointmentsPage = () => {
  const { location, can } = useAuth();
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  
  // Get appointments for the selected date
  const startDate = new Date(date);
  startDate.setHours(0, 0, 0, 0);
  const endDate = new Date(date);
  endDate.setHours(23, 59, 59, 999);
  
  const query = useAppointments(startDate.toISOString(), endDate.toISOString());
  const [booking, setBooking] = useState(false);

  if (!location) return <Alert severity="info">Choose a location to view appointments.</Alert>;

  return (
    <>
      <PageHeader
        title={`Appointments — ${location.name}`}
        actions={
          can("appointments.manage") && (
            <Button variant="contained" startIcon={<CalendarMonthIcon />} onClick={() => setBooking(true)}>
              Book Appointment
            </Button>
          )
        }
      />
      
      <Box sx={{ mb: 3, maxWidth: 300 }}>
        <TextField 
          type="date" 
          label="Select Date"
          value={date} 
          onChange={(e) => setDate(e.target.value)} 
          fullWidth
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </Box>

      {query.isPending ? <Loading /> : query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : (
        <Grid container spacing={2}>
          {query.data.length === 0 ? (
            <Grid size={12}>
              <Card><Typography sx={{ p: 4, textAlign: "center" }} color="textSecondary">No appointments for this date.</Typography></Card>
            </Grid>
          ) : (
            query.data.map((appt) => (
              <Grid size={{ xs: 12, md: 6, lg: 4 }} key={appt.id}>
                <AppointmentCard appt={appt} />
              </Grid>
            ))
          )}
        </Grid>
      )}

      {booking && <BookDialog onClose={() => setBooking(false)} dateStr={date} />}
    </>
  );
};

const AppointmentCard = ({ appt }: { appt: Appointment }) => {
  const notify = useNotify();
  const { can } = useAuth();
  const update = useUpdateAppointmentStatus();
  const [arriving, setArriving] = useState(false);

  const handleStatus = async (status: "cancelled" | "no_show") => {
    try {
      await update.mutateAsync({ id: appt.id, status });
      notify(`Appointment marked as ${status.replace('_', ' ')}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const name = appt.patient ? `${appt.patient.givenName} ${appt.patient.familyName}` : appt.patientName;
  const phone = appt.patient ? appt.patient.phone : appt.patientPhone;
  const time = new Date(appt.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <Card variant="outlined" sx={{ borderColor: appt.status === 'scheduled' ? 'primary.main' : 'divider' }}>
      <CardContent>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <Typography variant="h6">{time}</Typography>
          <Chip size="small" label={appt.status.replace('_', ' ')} color={
            appt.status === 'scheduled' ? 'primary' : 
            appt.status === 'checked_in' ? 'success' : 'default'
          } />
        </Stack>
        <Typography sx={{ fontWeight: 600, mt: 1 }}>{name}</Typography>
        <Typography variant="body2" color="textSecondary">{phone}</Typography>
        {appt.reason && <Typography variant="body2" sx={{ mt: 1 }}>Reason: {appt.reason}</Typography>}
        
        {appt.status === 'scheduled' && can("appointments.manage") && (
          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            {can("registration.check_in") && (
              <Button size="small" variant="contained" onClick={() => setArriving(true)}>Arrived — check in</Button>
            )}
            <Button size="small" variant="text" color="inherit" onClick={() => handleStatus('no_show')} loading={update.isPending}>No show</Button>
            <Button size="small" variant="text" color="error" onClick={() => handleStatus('cancelled')} loading={update.isPending}>Cancel</Button>
          </Stack>
        )}
        {appt.status === "checked_in" && (
          <Typography variant="body2" color="success" sx={{ mt: 2, fontWeight: 600 }}>
            Checked in — in the queue
          </Typography>
        )}
      </CardContent>
      {arriving && <ArrivalDialog appointment={appt} onClose={() => setArriving(false)} />}
    </Card>
  );
};

const BookDialog = ({ onClose, dateStr }: { onClose: () => void, dateStr: string }) => {
  const create = useCreateAppointment();
  const notify = useNotify();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [time, setTime] = useState("09:00");
  const [reason, setReason] = useState("");

  const submit = async () => {
    if (!name || !time) return;
    try {
      const startTime = new Date(`${dateStr}T${time}:00`);
      const endTime = new Date(startTime.getTime() + 30 * 60000); // 30 min duration
      
      await create.mutateAsync({
        patientName: name,
        patientPhone: phone,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
        reason,
      });
      notify("Appointment booked");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Book Appointment</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Patient Name (or MRN)" value={name} onChange={e => setName(e.target.value)} fullWidth />
          <TextField label="Phone Number" value={phone} onChange={e => setPhone(e.target.value)} fullWidth />
          <TextField type="time" label="Time" value={time} onChange={e => setTime(e.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true } }} />
          <TextField label="Reason for visit" value={reason} onChange={e => setReason(e.target.value)} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={create.isPending}>Book</Button>
      </DialogActions>
    </Dialog>
  );
};
