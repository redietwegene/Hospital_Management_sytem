import AddIcon from "@mui/icons-material/Add";
import { Alert, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { type FormEvent, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { type Supplier, useSaveSupplier, useSuppliers } from "../inventory.api";

export const SuppliersTab = () => {
  const { can } = useAuth();
  const editable = can("inventory.items.manage");
  const suppliers = useSuppliers(true);
  const [editing, setEditing] = useState<Supplier | null | undefined>(undefined);
  if (suppliers.isPending) return <Loading />;
  if (suppliers.isError) return <LoadError error={suppliers.error} onRetry={() => suppliers.refetch()} />;
  return (
    <Card>
      {editable && (
        <Stack direction="row" sx={{ p: 2, justifyContent: "flex-end" }}>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>
            Add supplier
          </Button>
        </Stack>
      )}
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Supplier</TableCell>
            <TableCell>Contact</TableCell>
            <TableCell>Phone</TableCell>
            <TableCell>Email</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {suppliers.data.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} align="center" sx={{ py: 5, color: "text.secondary" }}>
                No suppliers yet.
              </TableCell>
            </TableRow>
          )}
          {suppliers.data.map((s) => (
            <TableRow key={s.id} hover sx={{ opacity: s.isActive ? 1 : 0.6 }}>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {s.name} {!s.isActive && <Chip size="small" variant="outlined" label="Not used" />}
                </Typography>
                {s.address && (
                  <Typography variant="caption" color="textSecondary">
                    {s.address}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{s.contactPerson ?? "—"}</TableCell>
              <TableCell>{s.phone ?? "—"}</TableCell>
              <TableCell>{s.email ?? "—"}</TableCell>
              <TableCell align="right">{editable && <Button size="small" onClick={() => setEditing(s)}>Edit</Button>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {editing !== undefined && <SupplierDialog supplier={editing} onClose={() => setEditing(undefined)} />}
    </Card>
  );
};

const SupplierDialog = ({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveSupplier();
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    contactPerson: supplier?.contactPerson ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
    notes: supplier?.notes ?? "",
  });
  const [active, setActive] = useState(supplier?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || save.isPending) return;
    setError(null);
    const orNull = (v: string) => v.trim() || null;
    try {
      await save.mutateAsync({
        id: supplier?.id,
        input: {
          name: form.name.trim(),
          contactPerson: orNull(form.contactPerson),
          phone: orNull(form.phone),
          email: orNull(form.email),
          address: orNull(form.address),
          notes: orNull(form.notes),
          ...(supplier ? { isActive: active } : {}),
        },
      });
      notify(supplier ? "Supplier updated" : `${form.name.trim()} added`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>{supplier ? `Edit ${supplier.name}` : "Add supplier"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Grid container spacing={2}>
            <Grid size={12}>
              <TextField label="Name" value={form.name} onChange={set("name")} required autoFocus />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Contact person" value={form.contactPerson} onChange={set("contactPerson")} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField label="Phone" value={form.phone} onChange={set("phone")} slotProps={{ htmlInput: { inputMode: "tel" } }} />
            </Grid>
            <Grid size={12}>
              <TextField label="Email" type="email" value={form.email} onChange={set("email")} />
            </Grid>
            <Grid size={12}>
              <TextField label="Address" value={form.address} onChange={set("address")} />
            </Grid>
            <Grid size={12}>
              <TextField label="Notes" value={form.notes} onChange={set("notes")} multiline minRows={2} placeholder="e.g. delivers on Tuesdays, 30-day payment terms" />
            </Grid>
          </Grid>
          {supplier && <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label={active ? "Used for new orders" : "Not used for new orders"} />}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!form.name.trim()} loading={save.isPending}>
          {supplier ? "Save changes" : "Add supplier"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
