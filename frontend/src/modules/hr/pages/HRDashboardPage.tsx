import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, Table, TableBody, TableCell, TableHead, TableRow, Chip, Grid } from "@mui/material";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { useShifts, useAssignShift, usePayrollRecords, useGeneratePayroll } from "../hr.api";
import { useStaff } from "../../users/users.api";
import { useWards } from "../../inpatient/inpatient.api";
import { formatMoney, toMinor } from "../../../utils/money";

export const HRDashboardPage = () => {
  const { location, can } = useAuth();
  const canSeeShifts = can("hr.shifts.read");
  const canSeePayroll = can("hr.payroll.read");
  const shiftsQuery = useShifts(canSeeShifts && !!location);
  const payrollQuery = usePayrollRecords(canSeePayroll);

  const [assigningShift, setAssigningShift] = useState(false);
  const [generatingPayroll, setGeneratingPayroll] = useState(false);

  if (!location) return <Alert severity="info">Choose a location to view HR.</Alert>;
  const currency = location.facility.currency;

  return (
    <>
      <PageHeader
        title={`HR & Payroll — ${location.name}`}
        subtitle="Manage staff rosters, shifts, and calculate payroll."
        actions={
          <Stack direction="row" spacing={1}>
            {can("hr.shifts.manage") && (
              <Button variant="outlined" onClick={() => setAssigningShift(true)}>
                Assign Shift
              </Button>
            )}
            {can("hr.payroll.manage") && (
              <Button variant="contained" color="secondary" onClick={() => setGeneratingPayroll(true)}>
                Run Payroll
              </Button>
            )}
          </Stack>
        }
      />

      <Grid container spacing={3}>
        {canSeeShifts && (
        <Grid size={{ xs: 12, md: canSeePayroll ? 7 : 12 }}>
          <Card>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>Recent Shifts</Typography>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {shiftsQuery.isPending ? <Loading /> : shiftsQuery.isError ? <LoadError error={shiftsQuery.error} /> : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Staff Member</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Ward (Optional)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {shiftsQuery.data.length === 0 && (
                      <TableRow><TableCell colSpan={4} align="center">No shifts scheduled.</TableCell></TableRow>
                    )}
                    {shiftsQuery.data.map(shift => (
                      <TableRow key={shift.id}>
                        <TableCell sx={{ fontWeight: 600 }}>{shift.user.givenName} {shift.user.familyName}</TableCell>
                        <TableCell>{new Date(shift.startTime).toLocaleDateString()} - {new Date(shift.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</TableCell>
                        <TableCell>
                          <Chip size="small" color={shift.shiftType === "night" ? "primary" : shift.shiftType === "on_call" ? "warning" : "default"} label={shift.shiftType.replace("_", " ")} />
                        </TableCell>
                        <TableCell>{shift.ward?.name || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </Grid>
        )}

        {canSeePayroll && (
        <Grid size={{ xs: 12, md: canSeeShifts ? 5 : 12 }}>
          <Card>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>Recent Payslips</Typography>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {payrollQuery.isPending ? <Loading /> : payrollQuery.isError ? <LoadError error={payrollQuery.error} /> : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Staff</TableCell>
                      <TableCell>Period</TableCell>
                      <TableCell align="right">Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {payrollQuery.data.length === 0 && (
                      <TableRow><TableCell colSpan={3} align="center">No payroll generated.</TableCell></TableRow>
                    )}
                    {payrollQuery.data.map(pr => (
                      <TableRow key={pr.id}>
                        <TableCell>{pr.user.givenName}</TableCell>
                        <TableCell>{new Date(pr.periodStart).toLocaleDateString()} - {new Date(pr.periodEnd).toLocaleDateString()}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{formatMoney(pr.totalAmountMinor, currency)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </Grid>
        )}
      </Grid>

      {assigningShift && <AssignShiftDialog onClose={() => setAssigningShift(false)} />}
      {generatingPayroll && <GeneratePayrollDialog currency={currency} onClose={() => setGeneratingPayroll(false)} />}
    </>
  );
};

const AssignShiftDialog = ({ onClose }: { onClose: () => void }) => {
  const { can } = useAuth();
  const { data: staffList = { data: [] } } = useStaff({ page: 1, pageSize: 100, status: "active" });
  // Wards are optional here; only offered to users allowed to see them.
  const { data: wards = [] } = useWards(can("inpatient.read"));
  const assign = useAssignShift();
  const notify = useNotify();

  const [userId, setUserId] = useState("");
  const [wardId, setWardId] = useState("");
  const [type, setType] = useState("day");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const submit = async () => {
    if (!userId || !start || !end) return;
    try {
      await assign.mutateAsync({
        userId,
        wardId: wardId || undefined,
        shiftType: type,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString()
      });
      notify("Shift assigned successfully");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Assign Shift</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="Staff Member" slotProps={{ select: { native: true } }} value={userId} onChange={(e) => setUserId(e.target.value)} fullWidth>
            <option value=""></option>
            {staffList.data.map((u: any) => (
              <option value={u.id} key={u.id}>{u.givenName} {u.familyName} ({u.profession})</option>
            ))}
          </TextField>
          <TextField select label="Shift Type" slotProps={{ select: { native: true } }} value={type} onChange={(e) => setType(e.target.value)} fullWidth>
            <option value="day">Day Shift</option>
            <option value="night">Night Shift</option>
            <option value="on_call">On Call</option>
          </TextField>
          <TextField select label="Ward Assignment (Optional)" slotProps={{ select: { native: true } }} value={wardId} onChange={(e) => setWardId(e.target.value)} fullWidth>
            <option value="">-- No specific ward --</option>
            {wards.map((w: any) => (
              <option value={w.id} key={w.id}>{w.name}</option>
            ))}
          </TextField>
          <Stack direction="row" spacing={2}>
            <TextField type="datetime-local" label="Start Time" value={start} onChange={e => setStart(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
            <TextField type="datetime-local" label="End Time" value={end} onChange={e => setEnd(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={assign.isPending}>Assign</Button>
      </DialogActions>
    </Dialog>
  );
};

const GeneratePayrollDialog = ({ currency, onClose }: { currency: string; onClose: () => void }) => {
  const { data: staffList = { data: [] } } = useStaff({ page: 1, pageSize: 100, status: "active" });
  const generate = useGeneratePayroll();
  const notify = useNotify();

  const [userId, setUserId] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [base, setBase] = useState("");
  const [bonus, setBonus] = useState("");

  const submit = async () => {
    if (!userId || !periodStart || !periodEnd || !base) return;
    // Converted with the currency's own decimal places (2 for most, 0 for JPY, 3 for KWD…).
    const baseSalaryMinor = toMinor(base, currency);
    const shiftBonusMinor = toMinor(bonus || "0", currency);
    if (baseSalaryMinor === null || shiftBonusMinor === null) {
      notify("Enter the amounts as numbers, e.g. 1500 or 1500.50", "error");
      return;
    }
    try {
      await generate.mutateAsync({
        userId,
        periodStart: new Date(periodStart).toISOString(),
        periodEnd: new Date(periodEnd).toISOString(),
        baseSalaryMinor,
        shiftBonusMinor,
      });
      notify("Payroll generated successfully");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Run Payroll</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="Staff Member" slotProps={{ select: { native: true } }} value={userId} onChange={(e) => setUserId(e.target.value)} fullWidth>
            <option value=""></option>
            {staffList.data.map((u: any) => (
              <option value={u.id} key={u.id}>{u.givenName} {u.familyName} ({u.profession})</option>
            ))}
          </TextField>
          <Stack direction="row" spacing={2}>
            <TextField type="date" label="Period Start" value={periodStart} onChange={e => setPeriodStart(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
            <TextField type="date" label="Period End" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
          </Stack>
          <Stack direction="row" spacing={2}>
            <TextField label={`Base Salary (${currency})`} inputMode="decimal" value={base} onChange={e => setBase(e.target.value)} fullWidth />
            <TextField label={`Shift/Performance Bonus (${currency})`} inputMode="decimal" value={bonus} onChange={e => setBonus(e.target.value)} fullWidth />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="secondary" onClick={submit} loading={generate.isPending}>Generate</Button>
      </DialogActions>
    </Dialog>
  );
};
