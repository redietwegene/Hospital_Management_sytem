import { Alert, Box, Checkbox, Chip, FormControlLabel, Stack, Switch, Typography } from "@mui/material";
import { useMemo } from "react";
import type { Facility, Location } from "../../../types/api";
import { buildLocationTree, coveredLoginLocations, flattenTree } from "../../settings/location-tree";

interface LocationPickerProps {
  facilities: Facility[];
  locations: Location[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  allLocations: boolean;
  onAllLocationsChange: (value: boolean) => void;
  disabled?: boolean;
}

// Choose where a staff member may sign in. Picking a group (e.g. OPD) covers every
// sign-in location inside it, including ones added later.
export const LocationPicker = ({
  facilities,
  locations,
  selected,
  onChange,
  allLocations,
  onAllLocationsChange,
  disabled,
}: LocationPickerProps) => {
  const active = useMemo(() => locations.filter((l) => l.isActive), [locations]);
  const byFacility = useMemo(
    () =>
      facilities
        .map((f) => ({ facility: f, rows: flattenTree(buildLocationTree(active.filter((l) => l.facilityId === f.id))) }))
        .filter((g) => g.rows.length > 0),
    [facilities, active],
  );
  const parentOf = useMemo(() => new Map(active.map((l) => [l.id, l.parentId])), [active]);
  const covered = allLocations ? active.filter((l) => l.isLoginLocation) : coveredLoginLocations(active, selected);

  // True when an ancestor is selected, so this row is already included.
  const inheritedFrom = (id: string) => {
    let parent = parentOf.get(id);
    while (parent) {
      if (selected.has(parent)) return true;
      parent = parentOf.get(parent);
    }
    return false;
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  return (
    <Stack spacing={1.5}>
      <FormControlLabel
        control={<Switch checked={allLocations} onChange={(e) => onAllLocationsChange(e.target.checked)} disabled={disabled} />}
        label="Can sign in at every location"
      />
      {!allLocations && (
        <>
          {byFacility.length === 0 && (
            <Alert severity="info">No locations yet. Set them up under Hospital & locations.</Alert>
          )}
          {byFacility.map(({ facility, rows }) => (
            <Box key={facility.id}>
              {byFacility.length > 1 && (
                <Typography variant="overline" color="text.secondary">
                  {facility.name}
                </Typography>
              )}
              {rows.map((row) => {
                const inherited = inheritedFrom(row.id);
                return (
                  <FormControlLabel
                    key={row.id}
                    sx={{ display: "flex", ml: row.depth * 3, mr: 0 }}
                    disabled={disabled || inherited}
                    control={
                      <Checkbox size="small" checked={inherited || selected.has(row.id)} onChange={() => toggle(row.id)} />
                    }
                    label={
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <Typography variant="body2" sx={{ fontWeight: row.children.length > 0 ? 600 : 400 }}>
                          {row.name}
                        </Typography>
                        {row.children.length > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            includes all inside
                          </Typography>
                        )}
                      </Stack>
                    }
                  />
                );
              })}
            </Box>
          ))}
        </>
      )}
      <Box>
        <Typography variant="caption" color="text.secondary">
          Can sign in at ({covered.length}):
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
          {covered.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No location — suitable for back-office staff only.
            </Typography>
          ) : (
            covered.map((l) => <Chip key={l.id} size="small" label={l.name} />)
          )}
        </Box>
      </Box>
    </Stack>
  );
};
