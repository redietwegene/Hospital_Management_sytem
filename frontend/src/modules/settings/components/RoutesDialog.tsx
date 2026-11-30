import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { Loading } from "../../../components/common/QueryState";
import { api } from "../../../services/http/client";
import { errorMessage } from "../../../services/http/errors";
import type { Location, LocationService } from "../../../types/api";
import { serviceLabel } from "../location-services";

interface RouteRow {
  toLocationId: string;
  service: LocationService;
  minAgeYears: string;
  maxAgeYears: string;
}

interface ApiRoute {
  toLocationId: string;
  service: LocationService;
  minAgeYears: number | null;
  maxAgeYears: number | null;
}

const keyOf = (r: { toLocationId: string; service: string }) => `${r.toLocationId}|${r.service}`;
const ageOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

// Where patients usually go after this location. The first row matching the patient's age is
// pre-selected at check-in / "send on"; staff can always pick another destination.
export const RoutesDialog = ({ location, locations, onClose }: { location: Location; locations: Location[]; onClose: () => void }) => {
  const notify = useNotify();
  const queryClient = useQueryClient();
  const current = useQuery({
    queryKey: ["location-routes", location.id],
    queryFn: () => api.get<ApiRoute[]>(`/locations/${location.id}/routes`),
  });
  const save = useMutation({
    mutationFn: (routes: ApiRoute[]) => api.put<ApiRoute[]>(`/locations/${location.id}/routes`, { routes }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["location-routes", location.id] }),
  });
  const [rows, setRows] = useState<RouteRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const options = locations
    .filter((l) => l.isActive && l.id !== location.id)
    .flatMap((l) => l.services.map((service) => ({ toLocationId: l.id, service, label: `${l.name} — ${serviceLabel(service)}` })));

  const editing: RouteRow[] =
    rows ??
    (current.data ?? []).map((r) => ({
      toLocationId: r.toLocationId,
      service: r.service,
      minAgeYears: r.minAgeYears?.toString() ?? "",
      maxAgeYears: r.maxAgeYears?.toString() ?? "",
    }));

  const update = (index: number, patch: Partial<RouteRow>) =>
    setRows(editing.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync(
        editing
          .filter((r) => r.toLocationId)
          .map((r) => ({
            toLocationId: r.toLocationId,
            service: r.service,
            minAgeYears: ageOrNull(r.minAgeYears),
            maxAgeYears: ageOrNull(r.maxAgeYears),
          })),
      );
      notify("Next steps saved");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>Next steps from {location.name}</DialogTitle>
      <DialogContent>
        {current.isPending ? (
          <Loading />
        ) : (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              The first row that matches the patient's age is suggested when sending a patient on. Leave ages empty for
              everyone. Example: Triage Child for age under 15, Triage Adult for 15 and over.
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {options.length === 0 && <Alert severity="info">No other location offers services yet.</Alert>}
            {editing.map((row, index) => (
              <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
                <TextField
                  select
                  label="Send to"
                  value={row.toLocationId ? keyOf(row) : ""}
                  onChange={(e) => {
                    const option = options.find((o) => keyOf(o) === e.target.value);
                    if (option) update(index, { toLocationId: option.toLocationId, service: option.service });
                  }}
                >
                  {options.map((o) => (
                    <MenuItem key={keyOf(o)} value={keyOf(o)}>
                      {o.label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="From age"
                  type="number"
                  value={row.minAgeYears}
                  onChange={(e) => update(index, { minAgeYears: e.target.value })}
                  sx={{ maxWidth: { sm: 120 } }}
                />
                <TextField
                  label="Under age"
                  type="number"
                  value={row.maxAgeYears}
                  onChange={(e) => update(index, { maxAgeYears: e.target.value })}
                  sx={{ maxWidth: { sm: 120 } }}
                />
                <IconButton onClick={() => setRows(editing.filter((_, i) => i !== index))} aria-label="Remove">
                  <DeleteOutlinedIcon />
                </IconButton>
              </Stack>
            ))}
            <Button
              startIcon={<AddIcon />}
              sx={{ alignSelf: "flex-start" }}
              disabled={options.length === 0}
              onClick={() =>
                setRows([...editing, { toLocationId: "", service: options[0].service, minAgeYears: "", maxAgeYears: "" }])
              }
            >
              Add next step
            </Button>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};
