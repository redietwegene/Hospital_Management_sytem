import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import {
  Alert,
  Box,
  Button,
  Card,
  CardHeader,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import type { Specialty } from "../../../types/api";
import { useSaveSpecialty, useSpecialties } from "../settings.api";

const SpecialtyDialog = ({ specialty, onClose }: { specialty?: Specialty; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveSpecialty();
  const [name, setName] = useState(specialty?.name ?? "");
  const [code, setCode] = useState(specialty?.code ?? "");
  const [isActive, setIsActive] = useState(specialty?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({
        id: specialty?.id,
        input: specialty ? { name: name.trim(), code: code.trim(), isActive } : { name: name.trim(), code: code.trim() },
      });
      notify(specialty ? "Specialty saved" : "Specialty added");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{specialty ? `Edit ${specialty.name}` : "New specialty"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          <TextField label="Code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required helperText="e.g. PED" />
          {specialty && (
            <FormControlLabel
              control={<Switch checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />}
              label="Active (can be chosen for staff)"
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!name.trim() || !code.trim()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// The hospital's list of medical specialties, used on clinician profiles.
export const SpecialtiesCard = ({ canManage }: { canManage: boolean }) => {
  const specialties = useSpecialties();
  const [dialog, setDialog] = useState<{ specialty?: Specialty } | null>(null);

  return (
    <Card sx={{ mt: 2 }}>
      <CardHeader
        title="Specialties"
        subheader="Chosen on clinician profiles. Deactivate instead of deleting — staff records keep them."
        titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
        action={
          canManage && (
            <Button startIcon={<AddIcon />} onClick={() => setDialog({})}>
              Add specialty
            </Button>
          )
        }
      />
      <Divider />
      {specialties.isPending ? (
        <Loading />
      ) : (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "1fr 1fr 1fr" } }}>
          {specialties.data?.map((s) => (
            <Stack
              key={s.id}
              direction="row"
              spacing={1}
              sx={{ px: 2, py: 1, alignItems: "center", opacity: s.isActive ? 1 : 0.5, borderBottom: 1, borderColor: "divider" }}
            >
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                  {s.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                  {s.code}
                  {s.staffCount ? ` · ${s.staffCount} staff` : ""}
                </Typography>
              </Box>
              {!s.isActive && <Chip size="small" label="Inactive" />}
              {canManage && (
                <Tooltip title="Edit">
                  <IconButton size="small" onClick={() => setDialog({ specialty: s })}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          ))}
        </Box>
      )}
      {dialog && <SpecialtyDialog specialty={dialog.specialty} onClose={() => setDialog(null)} />}
    </Card>
  );
};
