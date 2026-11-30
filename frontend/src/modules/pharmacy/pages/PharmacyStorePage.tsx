import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography, Table, TableBody, TableCell, TableHead, TableRow, Chip } from "@mui/material";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useAuth } from "../../auth/auth-context";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { useInventory, useAddInventory, useDispenses, useMedications, usePendingOrders, usableStock, type PendingOrder } from "../pharmacy.api";
import { DispenseDialog } from "../components/DispenseDialog";
import { fullName } from "../../patients/patients.api";
import AddBoxIcon from '@mui/icons-material/AddBox';
import LocalPharmacyIcon from '@mui/icons-material/LocalPharmacy';

export const PharmacyStorePage = () => {
  const { location, can } = useAuth();
  const canDispense = can("pharmacy.dispense");
  const canSeePrescriptions = canDispense || can("pharmacy.prescriptions.read");
  const inventory = useInventory();
  const dispenses = useDispenses(canSeePrescriptions && !!location);
  const pending = usePendingOrders(canSeePrescriptions && !!location);
  const stock = usableStock(inventory.data);

  const [adding, setAdding] = useState(false);
  // undefined: closed; null: dispensing without a prescription; otherwise the prescription being filled.
  const [dispensing, setDispensing] = useState<PendingOrder | null | undefined>(undefined);

  if (!location) return <Alert severity="info">Choose a location to view pharmacy inventory.</Alert>;

  return (
    <>
      <PageHeader
        title={`Pharmacy Store — ${location.name}`}
        subtitle="Fill prescriptions, manage medication stock and view the dispensing log."
        actions={
          <Stack direction="row" spacing={1}>
            {canDispense && (
              <Button variant="outlined" startIcon={<LocalPharmacyIcon />} onClick={() => setDispensing(null)}>
                Dispense without prescription
              </Button>
            )}
            {can("inventory.receive") && (
              <Button variant="contained" startIcon={<AddBoxIcon />} onClick={() => setAdding(true)}>
                Receive Stock
              </Button>
            )}
          </Stack>
        }
      />

      <Stack spacing={3}>
        {canSeePrescriptions && (
          <Card>
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
              <Typography variant="h6" sx={{ fontWeight: 600 }}>
                Prescriptions waiting {pending.data && pending.data.length > 0 && <Chip size="small" color="primary" label={pending.data.length} sx={{ ml: 1 }} />}
              </Typography>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {pending.isPending ? <Loading /> : pending.isError ? <LoadError error={pending.error} onRetry={() => pending.refetch()} /> : (
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Prescribed</TableCell>
                      <TableCell>Patient</TableCell>
                      <TableCell>Medication & dose</TableCell>
                      <TableCell>Prescriber</TableCell>
                      <TableCell align="right">In stock</TableCell>
                      <TableCell align="right"></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pending.data.length === 0 && (
                      <TableRow><TableCell colSpan={6} align="center">No prescriptions waiting.</TableCell></TableRow>
                    )}
                    {pending.data.map((order) => {
                      const inStock = stock.get(order.medicationId) ?? 0;
                      return (
                        <TableRow key={order.id}>
                          <TableCell>{new Date(order.prescribedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</TableCell>
                          <TableCell>
                            <Typography sx={{ fontWeight: 600 }}>{fullName(order.patient)}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {order.patient.mrn}{order.visit.type === "inpatient" ? " · Inpatient" : order.visit.type === "emergency" ? " · Emergency" : ""}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography>{order.medication.name} {order.medication.strength}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {order.dosage} · {order.route} · {order.frequency}{order.durationDays ? ` · ${order.durationDays} days` : ""}
                              {order.dispensedQuantity > 0 ? ` · ${order.dispensedQuantity} supplied so far` : ""}
                            </Typography>
                          </TableCell>
                          <TableCell>{order.prescriber ? `${order.prescriber.givenName} ${order.prescriber.familyName}` : "—"}</TableCell>
                          <TableCell align="right">
                            {inStock === 0 ? <Chip size="small" color="error" label="Out of stock" /> : inStock}
                          </TableCell>
                          <TableCell align="right">
                            {canDispense && (
                              <Button size="small" variant="contained" disabled={inStock === 0} onClick={() => setDispensing(order)}>
                                Dispense
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="h6" sx={{ fontWeight: 600 }}>Current Inventory</Typography>
          </Box>
          <CardContent sx={{ p: 0 }}>
            {inventory.isPending ? <Loading /> : inventory.isError ? <LoadError error={inventory.error} onRetry={() => inventory.refetch()} /> : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Medication</TableCell>
                    <TableCell>Batch</TableCell>
                    <TableCell>Expiry Date</TableCell>
                    <TableCell align="right">Qty in Stock</TableCell>
                    <TableCell align="right">Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {inventory.data.length === 0 && (
                    <TableRow><TableCell colSpan={5} align="center">No stock available.</TableCell></TableRow>
                  )}
                  {inventory.data.map(item => {
                    const isLow = item.quantity > 0 && item.quantity <= 50;
                    const isOut = item.quantity === 0;
                    const isExpired = new Date(item.expiryDate) < new Date();
                    
                    return (
                      <TableRow key={item.id}>
                        <TableCell sx={{ fontWeight: 600 }}>{item.medication.name} {item.medication.strength}</TableCell>
                        <TableCell>{item.batchNumber}</TableCell>
                        <TableCell>{new Date(item.expiryDate).toLocaleDateString()}</TableCell>
                        <TableCell align="right">{item.quantity}</TableCell>
                        <TableCell align="right">
                          {isExpired ? <Chip size="small" color="error" label="Expired" /> :
                           isOut ? <Chip size="small" color="error" label="Out of stock" /> :
                           isLow ? <Chip size="small" color="warning" label="Low stock" /> :
                           <Chip size="small" color="success" label="In stock" />}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {canSeePrescriptions && (
        <Card>
          <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="h6" sx={{ fontWeight: 600 }}>Recent Dispenses</Typography>
          </Box>
          <CardContent sx={{ p: 0 }}>
             {dispenses.isPending ? <Loading /> : dispenses.isError ? <LoadError error={dispenses.error} onRetry={() => dispenses.refetch()} /> : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Medication</TableCell>
                    <TableCell align="right">Qty</TableCell>
                    <TableCell>Patient</TableCell>
                    <TableCell>Dispensed By</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {dispenses.data.length === 0 && (
                    <TableRow><TableCell colSpan={5} align="center">No dispenses recorded.</TableCell></TableRow>
                  )}
                  {dispenses.data.map(d => (
                    <TableRow key={d.id}>
                      <TableCell>{new Date(d.dispensedAt).toLocaleString()}</TableCell>
                      <TableCell>{d.medication.name}</TableCell>
                      <TableCell align="right">{d.quantity}</TableCell>
                      <TableCell>{d.patient.givenName} {d.patient.familyName}</TableCell>
                      <TableCell>{d.dispensedBy.givenName}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        )}
      </Stack>

      {adding && <ReceiveStockDialog onClose={() => setAdding(false)} />}
      {dispensing !== undefined && (
        <DispenseDialog order={dispensing ?? undefined} stock={stock} onClose={() => setDispensing(undefined)} />
      )}
    </>
  );
};

const ReceiveStockDialog = ({ onClose }: { onClose: () => void }) => {
  const { data: meds = [] } = useMedications();
  const create = useAddInventory();
  const notify = useNotify();

  const [medId, setMedId] = useState("");
  const [batch, setBatch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [qty, setQty] = useState("");

  const submit = async () => {
    if (!medId || !batch || !expiry || !qty) return;
    try {
      await create.mutateAsync({
        medicationId: medId,
        batchNumber: batch,
        expiryDate: new Date(expiry).toISOString(),
        quantity: parseInt(qty),
      });
      notify("Stock received successfully");
      onClose();
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Receive New Stock</DialogTitle>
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
          <TextField label="Batch Number" value={batch} onChange={e => setBatch(e.target.value)} fullWidth />
          <TextField type="date" label="Expiry Date" value={expiry} onChange={e => setExpiry(e.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="number" label="Quantity Received" value={qty} onChange={e => setQty(e.target.value)} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} loading={create.isPending}>Save Stock</Button>
      </DialogActions>
    </Dialog>
  );
};
