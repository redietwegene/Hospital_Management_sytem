import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import type { Location, LocationService } from "../../../types/api";
import { LOCATION_SERVICES } from "../location-services";
import { buildLocationTree, descendantIds, flattenTree } from "../location-tree";
import { useSaveLocation, useSpecialties } from "../settings.api";

interface LocationDialogProps {
  facilityId: string;
  // All locations of the facility, used for the parent picker.
  locations: Location[];
  location?: Location;
  defaultParentId?: string | null;
  onClose: () => void;
}

export const LocationDialog = ({ facilityId, locations, location, defaultParentId, onClose }: LocationDialogProps) => {
  const notify = useNotify();
  const save = useSaveLocation();
  const [name, setName] = useState(location?.name ?? "");
  const [code, setCode] = useState(location?.code ?? "");
  const [description, setDescription] = useState(location?.description ?? "");
  const [parentId, setParentId] = useState<string>(location?.parentId ?? defaultParentId ?? "");
  const [isLoginLocation, setIsLoginLocation] = useState(location?.isLoginLocation ?? true);
  const [services, setServices] = useState<Set<LocationService>>(new Set(location?.services ?? []));
  const [specialtyId, setSpecialtyId] = useState(location?.specialtyId ?? "");
  const specialties = useSpecialties();
  const [error, setError] = useState<string | null>(null);

  // A location can't be moved under itself or its descendants.
  const parentOptions = useMemo(() => {
    const nodes = flattenTree(buildLocationTree(locations.filter((l) => l.isActive || l.id === location?.parentId)));
    if (!location) return nodes;
    const self = nodes.find((n) => n.id === location.id);
    const excluded = new Set([location.id, ...(self ? descendantIds(self) : [])]);
    return nodes.filter((n) => !excluded.has(n.id));
  }, [locations, location]);

  const toggleService = (service: LocationService) => {
    const next = new Set(services);
    if (next.has(service)) next.delete(service);
    else next.add(service);
    setServices(next);
  };

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({
        id: location?.id,
        input: {
          ...(location ? {} : { facilityId }),
          name: name.trim(),
          code: code.trim(),
          description: description.trim() || null,
          parentId: parentId || null,
          isLoginLocation,
          services: [...services],
          specialtyId: specialtyId || null,
        },
      });
      notify(location ? "Location saved" : "Location created");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{location ? `Edit ${location.name}` : "New location"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            <TextField
              label="Code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
              helperText="e.g. OPD-ADULT"
              sx={{ maxWidth: { sm: 180 } }}
            />
          </Stack>
          <TextField select label="Inside" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <MenuItem value="">— Top level —</MenuItem>
            {parentOptions.map((n) => (
              <MenuItem key={n.id} value={n.id} sx={{ pl: 2 + n.depth * 2 }}>
                {n.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            multiline
            minRows={2}
          />
          <Box>
            <FormControlLabel
              control={<Switch checked={isLoginLocation} onChange={(e) => setIsLoginLocation(e.target.checked)} />}
              label="Staff can sign in here"
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6, mt: -0.5 }}>
              Turn off for groups like “OPD” that only contain other locations.
            </Typography>
          </Box>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Services provided here
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              {LOCATION_SERVICES.map((s) => (
                <Chip
                  key={s.key}
                  label={s.label}
                  onClick={() => toggleService(s.key)}
                  color={services.has(s.key) ? "primary" : "default"}
                  variant={services.has(s.key) ? "filled" : "outlined"}
                />
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Decides which queues and worklists staff see when signed in here. A group (e.g. “OPD”) with
              Consultation gets a shared queue that every room inside it can take patients from.
            </Typography>
          </Box>
          <TextField
            select
            label="Specialty clinic (optional)"
            value={specialtyId}
            onChange={(e) => setSpecialtyId(e.target.value)}
            helperText="Suggested when a patient needs this specialty, e.g. Eye Clinic → Ophthalmology"
          >
            <MenuItem value="">None — general</MenuItem>
            {specialties.data
              ?.filter((s) => s.isActive || s.id === location?.specialtyId)
              .map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!name.trim() || !code.trim()}>
          {location ? "Save" : "Create location"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
