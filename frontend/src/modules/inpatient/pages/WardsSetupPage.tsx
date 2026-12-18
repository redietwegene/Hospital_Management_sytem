import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import {
  Alert,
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
  FormControlLabel,
  Menu,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { type FormEvent, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { expandBedCodes } from "../bed-codes";
import { type SetupBed, type SetupWard, useAddBeds, useSaveWard, useUpdateBed, useWardSetup } from "../inpatient.api";

const STATUS_LABEL: Record<SetupBed["status"], string> = { available: "Free", occupied: "Occupied", cleaning: "Cleaning", maintenance: "Maintenance" };

// Wards and beds of the facility the user works at. Day-to-day bed status is on the Bed Board.
export const WardsSetupPage = () => {
  const { location } = useAuth();
  const wards = useWardSetup();
  const [editingWard, setEditingWard] = useState<SetupWard | null | undefined>(undefined);
  const [addingTo, setAddingTo] = useState<SetupWard | null>(null);
  const [bedMenu, setBedMenu] = useState<{ anchor: HTMLElement; bed: SetupBed } | null>(null);
  const [renaming, setRenaming] = useState<SetupBed | null>(null);
  const updateBed = useUpdateBed();
  const notify = useNotify();

  if (!location) return <Alert severity="info">Choose a location first: wards belong to the facility you work at.</Alert>;

  const setBedActive = async (bed: SetupBed, isActive: boolean) => {
    setBedMenu(null);
    try {
      await updateBed.mutateAsync({ id: bed.id, input: { isActive } });
      notify(isActive ? `Bed ${bed.code} is back in use` : `Bed ${bed.code} taken out of use`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Wards & beds"
        subtitle={`Set up the wards and beds of ${location.facility.name}. Admitting, moving and cleaning beds happens on the Bed Board.`}
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditingWard(null)}>
            Add ward
          </Button>
        }
      />
      {wards.isPending ? (
        <Loading />
      ) : wards.isError ? (
        <LoadError error={wards.error} onRetry={() => wards.refetch()} />
      ) : wards.data.length === 0 ? (
        <Card>
          <Typography color="textSecondary" sx={{ p: 5, textAlign: "center" }}>
            No wards yet. Add your first ward, then its beds.
          </Typography>
        </Card>
      ) : (
        <Stack spacing={2}>
          {wards.data.map((ward) => {
            const inUse = ward.beds.filter((b) => b.isActive);
            return (
              <Card key={ward.id} sx={{ opacity: ward.isActive ? 1 : 0.65 }}>
                <CardHeader
                  title={
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <span>{ward.name}</span>
                      {!ward.isActive && <Chip size="small" variant="outlined" label="Inactive" />}
                    </Stack>
                  }
                  subheader={[
                    ward.description,
                    `${inUse.length} bed${inUse.length === 1 ? "" : "s"} · ${inUse.filter((b) => b.occupied).length} occupied`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  slotProps={{ title: { variant: "subtitle1" } }}
                  action={
                    <Stack direction="row" spacing={1}>
                      {ward.isActive && (
                        <Button size="small" startIcon={<AddIcon />} onClick={() => setAddingTo(ward)}>
                          Add beds
                        </Button>
                      )}
                      <Button size="small" color="inherit" startIcon={<EditIcon />} onClick={() => setEditingWard(ward)}>
                        Edit
                      </Button>
                    </Stack>
                  }
                />
                <CardContent sx={{ pt: 0 }}>
                  {ward.beds.length === 0 ? (
                    <Typography variant="body2" color="textSecondary">
                      No beds yet.
                    </Typography>
                  ) : (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                      {ward.beds.map((bed) => (
                        <Chip
                          key={bed.id}
                          label={bed.isActive ? `${bed.code} · ${bed.occupied ? "Occupied" : STATUS_LABEL[bed.status]}` : `${bed.code} · Out of use`}
                          variant={bed.isActive ? "outlined" : "filled"}
                          color={!bed.isActive ? "default" : bed.occupied ? "warning" : "default"}
                          onClick={(e) => setBedMenu({ anchor: e.currentTarget, bed })}
                          sx={{ textDecoration: bed.isActive ? "none" : "line-through" }}
                        />
                      ))}
                    </Box>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}

      <Menu anchorEl={bedMenu?.anchor} open={!!bedMenu} onClose={() => setBedMenu(null)}>
        {bedMenu && [
          <MenuItem
            key="rename"
            onClick={() => {
              setRenaming(bedMenu.bed);
              setBedMenu(null);
            }}
          >
            Rename
          </MenuItem>,
          bedMenu.bed.isActive ? (
            <MenuItem key="off" onClick={() => setBedActive(bedMenu.bed, false)} disabled={bedMenu.bed.occupied}>
              {bedMenu.bed.occupied ? "Take out of use (a patient is in it)" : "Take out of use"}
            </MenuItem>
          ) : (
            <MenuItem key="on" onClick={() => setBedActive(bedMenu.bed, true)}>
              Put back in use
            </MenuItem>
          ),
        ]}
      </Menu>

      {editingWard !== undefined && <WardDialog ward={editingWard} onClose={() => setEditingWard(undefined)} />}
      {addingTo && <AddBedsDialog ward={addingTo} onClose={() => setAddingTo(null)} />}
      {renaming && <RenameBedDialog bed={renaming} onClose={() => setRenaming(null)} />}
    </>
  );
};

const WardDialog = ({ ward, onClose }: { ward: SetupWard | null; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveWard();
  const [name, setName] = useState(ward?.name ?? "");
  const [description, setDescription] = useState(ward?.description ?? "");
  const [active, setActive] = useState(ward?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const occupied = ward?.beds.some((b) => b.occupied) ?? false;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || save.isPending) return;
    setError(null);
    try {
      const input = { name: name.trim(), description: description.trim() || null, ...(ward ? { isActive: active } : {}) };
      await save.mutateAsync({ id: ward?.id, input });
      notify(ward ? `${input.name} updated` : `${input.name} added — now add its beds`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>{ward ? `Edit ${ward.name}` : "Add ward"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="e.g. Surgical Ward" />
          <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional, e.g. Adult female" />
          {ward && (
            <FormControlLabel
              control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} disabled={occupied && active} />}
              label={occupied && active ? "In use (patients are admitted here)" : active ? "In use" : "Inactive: hidden from the Bed Board"}
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!name.trim()} loading={save.isPending}>
          {ward ? "Save changes" : "Add ward"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const AddBedsDialog = ({ ward, onClose }: { ward: SetupWard; onClose: () => void }) => {
  const notify = useNotify();
  const add = useAddBeds();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { codes, error: parseError } = expandBedCodes(text);
  const existing = new Set(ward.beds.map((b) => b.code.toUpperCase()));
  const clash = codes.filter((c) => existing.has(c.toUpperCase()));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (codes.length === 0 || parseError || clash.length > 0 || add.isPending) return;
    setError(null);
    try {
      const { added } = await add.mutateAsync({ wardId: ward.id, codes });
      notify(`${added} bed${added === 1 ? "" : "s"} added to ${ward.name}`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={add.isPending ? undefined : onClose} maxWidth="sm" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Add beds to {ward.name}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Bed codes"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            placeholder="e.g. B1-B12  or  ICU-01-ICU-06, ISO-1"
            error={!!parseError || clash.length > 0}
            helperText={
              parseError ?? (clash.length > 0 ? `Already in this ward: ${clash.join(", ")}` : "Separate with commas. A range like B1-B12 adds every bed in between.")
            }
          />
          {codes.length > 0 && !parseError && (
            <Box>
              <Typography variant="caption" color="textSecondary" component="div" sx={{ mb: 0.5 }}>
                {codes.length} bed{codes.length === 1 ? "" : "s"} will be added:
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, maxHeight: 160, overflowY: "auto" }}>
                {codes.map((c) => (
                  <Chip key={c} size="small" label={c} color={existing.has(c.toUpperCase()) ? "error" : "default"} />
                ))}
              </Box>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={add.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={codes.length === 0 || !!parseError || clash.length > 0} loading={add.isPending}>
          {codes.length > 0 && !parseError ? `Add ${codes.length} bed${codes.length === 1 ? "" : "s"}` : "Add beds"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const RenameBedDialog = ({ bed, onClose }: { bed: SetupBed; onClose: () => void }) => {
  const notify = useNotify();
  const update = useUpdateBed();
  const [code, setCode] = useState(bed.code);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || update.isPending) return;
    setError(null);
    try {
      await update.mutateAsync({ id: bed.id, input: { code: code.trim() } });
      notify(`Bed renamed to ${code.trim()}`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={update.isPending ? undefined : onClose} maxWidth="xs" fullWidth slotProps={{ paper: { component: "form", onSubmit: submit } as object }}>
      <DialogTitle>Rename bed {bed.code}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Bed code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={update.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={!code.trim() || code.trim() === bed.code} loading={update.isPending}>
          Rename
        </Button>
      </DialogActions>
    </Dialog>
  );
};
