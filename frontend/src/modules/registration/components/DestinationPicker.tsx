import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import {
  Box,
  Chip,
  CircularProgress,
  ListSubheader,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Destination, DestinationClinician, Destinations } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { serviceLabel } from "../../settings/location-services";
import { useSpecialties } from "../../settings/settings.api";
import { useDestinations } from "../registration.api";

interface DestinationPickerProps {
  patientId?: string;
  value: Destination | null;
  onChange: (value: Destination | null) => void;
  label?: string;
}

const keyOf = (d: { locationId: string; service: string }) => `${d.locationId}|${d.service}`;

const clinicianName = (c: Pick<DestinationClinician, "title" | "givenName" | "familyName">) =>
  [c.title, c.givenName, c.familyName].filter(Boolean).join(" ");

const waitingText = (n: number) => (n === 0 ? "no one waiting" : `${n} waiting`);

// "Send to" choice:
//  1. optional specialty the patient needs (e.g. Ophthalmology),
//  2. a destination — the best suggestion is pre-selected (specialty, then age routes; least busy first),
//  3. optional specific clinician at that destination (on-duty staff listed first).
export const DestinationPicker = ({ patientId, value, onChange, label = "Send to" }: DestinationPickerProps) => {
  const { location } = useAuth();
  const specialties = useSpecialties();
  const [specialtyId, setSpecialtyId] = useState(value?.specialtyId ?? "");
  const destinations = useDestinations(location?.id, patientId, specialtyId || undefined);
  // True until the user picks a destination themselves; while true we follow the best suggestion.
  const auto = useRef(!value);

  const data: Destinations | undefined = destinations.data;
  const suggestions = useMemo(() => data?.suggestions ?? [], [data]);
  const options = useMemo(
    () =>
      (data?.locations ?? []).flatMap((l) =>
        l.services.map((service) => ({
          locationId: l.id,
          service,
          label: `${l.name} — ${serviceLabel(service)}`,
          waiting: l.waiting[service] ?? 0,
        })),
      ),
    [data],
  );
  const selectedLocation = data?.locations.find((l) => l.id === value?.locationId);

  // Follow the best suggestion until the user chooses otherwise.
  useEffect(() => {
    if (!auto.current) return;
    const best = suggestions[0];
    if (!best) return;
    if (value && keyOf(value) === keyOf(best) && (value.specialtyId ?? "") === specialtyId) return;
    onChange({ locationId: best.locationId, service: best.service, specialtyId: specialtyId || null, assignedToId: null });
  }, [suggestions, specialtyId, value, onChange]);

  const choose = (locationId: string, service: Destination["service"]) => {
    auto.current = false;
    onChange({ locationId, service, specialtyId: specialtyId || null, assignedToId: null });
  };

  const changeSpecialty = (next: string) => {
    setSpecialtyId(next);
    auto.current = true;
    if (value) onChange({ ...value, specialtyId: next || null, assignedToId: null });
  };

  // Clinicians at the chosen place: those with the needed specialty first, then on duty.
  const clinicians = useMemo(
    () =>
      [...(selectedLocation?.clinicians ?? [])].sort(
        (a, b) =>
          Number(b.specialty?.id === specialtyId) - Number(a.specialty?.id === specialtyId) || Number(b.onDuty) - Number(a.onDuty),
      ),
    [selectedLocation, specialtyId],
  );

  if (destinations.isPending) return <CircularProgress size={24} />;

  return (
    <Stack spacing={2}>
      <TextField
        select
        label="Specialty needed (optional)"
        value={specialtyId}
        onChange={(e) => changeSpecialty(e.target.value)}
      >
        <MenuItem value="">None — general</MenuItem>
        {specialties.data
          ?.filter((s) => s.isActive)
          .map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.name}
            </MenuItem>
          ))}
      </TextField>

      {suggestions.length > 0 ? (
        <Box>
          <Typography variant="caption" color="text.secondary">
            Suggested {specialtyId ? "for this specialty" : "for this patient"} — least busy first
          </Typography>
          <Stack spacing={1} sx={{ mt: 0.5 }}>
            {suggestions.map((s, index) => {
              const selected = value && keyOf(value) === keyOf(s);
              return (
                <Box
                  key={keyOf(s)}
                  role="button"
                  tabIndex={0}
                  onClick={() => choose(s.locationId, s.service)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && choose(s.locationId, s.service)}
                  sx={{
                    p: 1.25,
                    border: 2,
                    borderRadius: 2,
                    cursor: "pointer",
                    borderColor: selected ? "primary.main" : "divider",
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                  <Box sx={{ flexGrow: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {s.locationName} — {serviceLabel(s.service)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {waitingText(s.waiting)}
                    </Typography>
                  </Box>
                  {index === 0 && suggestions.length > 1 && <Chip size="small" label="Least busy" />}
                </Box>
              );
            })}
          </Stack>
        </Box>
      ) : (
        specialtyId && (
          <Typography variant="body2" color="text.secondary">
            No clinic or on-duty specialist for this specialty right now — choose a destination below.
          </Typography>
        )
      )}

      <TextField
        select
        label={suggestions.length > 0 ? "Or another destination" : label}
        value={value && options.some((o) => keyOf(o) === keyOf(value)) ? keyOf(value) : ""}
        onChange={(e) => {
          const option = options.find((o) => keyOf(o) === e.target.value);
          if (option) choose(option.locationId, option.service);
        }}
        helperText={options.length === 0 ? "No locations offer services yet — set them up under Hospital & locations" : undefined}
      >
        {options.map((o) => (
          <MenuItem key={keyOf(o)} value={keyOf(o)}>
            {o.label} ({waitingText(o.waiting)})
          </MenuItem>
        ))}
      </TextField>

      {value && selectedLocation && (
        <TextField
          select
          label="Doctor / clinician (optional)"
          value={value.assignedToId ?? ""}
          onChange={(e) => onChange({ ...value, assignedToId: e.target.value || null })}
          helperText={
            clinicians.length === 0
              ? `No clinicians are assigned to ${selectedLocation.name}`
              : "Leave as “Any” to let whoever is free take the patient"
          }
        >
          <MenuItem value="">Any available</MenuItem>
          {clinicians.length > 0 && <ListSubheader>● on duty now · ○ not signed in here</ListSubheader>}
          {clinicians.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              <FiberManualRecordIcon
                sx={{ fontSize: 10, mr: 1, color: c.onDuty ? "success.main" : "action.disabled" }}
                aria-label={c.onDuty ? "On duty" : "Not signed in here"}
              />
              {clinicianName(c)}
              {c.specialty && (
                <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>
                  · {c.specialty.name}
                </Typography>
              )}
            </MenuItem>
          ))}
        </TextField>
      )}
    </Stack>
  );
};
