import AddIcon from "@mui/icons-material/Add";
import BlockIcon from "@mui/icons-material/Block";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import EditIcon from "@mui/icons-material/Edit";
import AltRouteIcon from "@mui/icons-material/AltRoute";
import LoginIcon from "@mui/icons-material/Login";
import SubdirectoryArrowRightIcon from "@mui/icons-material/SubdirectoryArrowRight";
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import type { Facility, Location } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { FacilityDialog } from "../components/FacilityDialog";
import { LocationDialog } from "../components/LocationDialog";
import { RoutesDialog } from "../components/RoutesDialog";
import { SpecialtiesCard } from "../components/SpecialtiesCard";
import { serviceLabel } from "../location-services";
import { buildLocationTree, flattenTree } from "../location-tree";
import { useFacilities, useLocations, useSaveLocation } from "../settings.api";

const Detail = ({ label, value }: { label: string; value: string | null }) => (
  <Box>
    <Typography variant="caption" color="text.secondary">
      {label}
    </Typography>
    <Typography variant="body2">{value || "—"}</Typography>
  </Box>
);

type LocationDialogState = { location?: Location; parentId?: string | null } | null;

export const LocationsPage = () => {
  const { can } = useAuth();
  const canManage = can("settings.manage");
  const notify = useNotify();
  const facilities = useFacilities();
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [facilityDialog, setFacilityDialog] = useState<{ facility?: Facility } | null>(null);
  const [locationDialog, setLocationDialog] = useState<LocationDialogState>(null);
  const [routesFor, setRoutesFor] = useState<Location | null>(null);

  const facility = facilities.data?.find((f) => f.id === selectedFacilityId) ?? facilities.data?.[0];
  // Always load inactive ones too: the parent picker and tree need the full picture.
  const locations = useLocations(facility?.id, true);
  const saveLocation = useSaveLocation();

  if (facilities.isPending) return <Loading />;
  if (facilities.isError) return <LoadError error={facilities.error} onRetry={() => facilities.refetch()} />;

  const all = locations.data ?? [];
  const rows = flattenTree(buildLocationTree(showInactive ? all : all.filter((l) => l.isActive)));
  const signInCount = all.filter((l) => l.isActive && l.isLoginLocation).length;

  const setActive = async (location: Location, isActive: boolean) => {
    try {
      await saveLocation.mutateAsync({ id: location.id, input: { isActive } });
      notify(`${location.name} ${isActive ? "activated" : "deactivated"}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <>
      <PageHeader
        title="Hospital & locations"
        subtitle="Set up the facility and the places where staff work. Staff choose one of the sign-in locations after logging in."
        actions={
          canManage && (
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setFacilityDialog({})}>
              Add facility
            </Button>
          )
        }
      />

      {facility && (
        <Card sx={{ mb: 2 }}>
          <CardHeader
            title={
              (facilities.data?.length ?? 0) > 1 ? (
                <TextField
                  select
                  value={facility.id}
                  onChange={(e) => setSelectedFacilityId(e.target.value)}
                  sx={{ minWidth: 260 }}
                >
                  {facilities.data!.map((f) => (
                    <MenuItem key={f.id} value={f.id}>
                      {f.name} {!f.isActive && "(inactive)"}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                facility.name
              )
            }
            subheader={(facilities.data?.length ?? 0) > 1 ? undefined : `Code ${facility.code}`}
            titleTypographyProps={{ variant: "h6" }}
            action={
              canManage && (
                <Button startIcon={<EditIcon />} onClick={() => setFacilityDialog({ facility })}>
                  Edit
                </Button>
              )
            }
          />
          <CardContent sx={{ pt: 0 }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(6, 1fr)" }, gap: 2 }}>
              <Detail label="Time zone" value={facility.timeZone} />
              <Detail label="Currency" value={facility.currency} />
              <Detail label="Calendar" value={facility.calendar} />
              <Detail label="Language" value={facility.locale} />
              <Detail label="Country" value={facility.country} />
              <Detail label="Phone" value={facility.phone} />
            </Box>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Locations"
          subheader={`${signInCount} sign-in location${signInCount === 1 ? "" : "s"}`}
          titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
          action={
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <FormControlLabel
                control={<Switch size="small" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />}
                label="Show inactive"
              />
              {canManage && facility && (
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setLocationDialog({ parentId: null })}>
                  Add location
                </Button>
              )}
            </Stack>
          }
        />
        <Divider />
        {locations.isPending ? (
          <Loading />
        ) : locations.isError ? (
          <Box sx={{ p: 2 }}>
            <LoadError error={locations.error} onRetry={() => locations.refetch()} />
          </Box>
        ) : rows.length === 0 ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <Typography color="text.secondary">No locations yet.</Typography>
            <Typography variant="body2" color="text.secondary">
              Start with departments such as OPD, Triage, Laboratory and Pharmacy, then add the rooms or units inside them.
            </Typography>
          </Box>
        ) : (
          <Box>
            {rows.map((row) => (
              <Stack
                key={row.id}
                direction="row"
                spacing={1.5}
                sx={{
                  alignItems: "center",
                  px: 2,
                  py: 1.25,
                  pl: 2 + row.depth * 3,
                  borderBottom: 1,
                  borderColor: "divider",
                  opacity: row.isActive ? 1 : 0.5,
                }}
              >
                {row.depth > 0 && <SubdirectoryArrowRightIcon fontSize="small" color="disabled" />}
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ fontWeight: row.children.length > 0 ? 600 : 400 }}>{row.name}</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                      {row.code}
                    </Typography>
                    {row.isLoginLocation && (
                      <Chip size="small" icon={<LoginIcon />} label="Sign-in" variant="outlined" />
                    )}
                    {row.specialty && <Chip size="small" variant="outlined" label={row.specialty.name} />}
                    {!row.isActive && <Chip size="small" label="Inactive" />}
                  </Stack>
                  {row.services.length > 0 && (
                    <Typography variant="caption" color="text.secondary">
                      {row.services.map(serviceLabel).join(" · ")}
                    </Typography>
                  )}
                </Box>
                {canManage && (
                  <Stack direction="row" sx={{ flexShrink: 0 }}>
                    {row.isActive && (
                      <Tooltip title="Add location inside">
                        <IconButton size="small" onClick={() => setLocationDialog({ parentId: row.id })}>
                          <AddIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    {row.isActive && row.services.length > 0 && (
                      <Tooltip title="Next steps (where patients go from here)">
                        <IconButton size="small" onClick={() => setRoutesFor(row)}>
                          <AltRouteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => setLocationDialog({ location: row })}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={row.isActive ? "Deactivate" : "Activate"}>
                      <IconButton size="small" onClick={() => setActive(row, !row.isActive)}>
                        {row.isActive ? <BlockIcon fontSize="small" /> : <CheckCircleOutlinedIcon fontSize="small" />}
                      </IconButton>
                    </Tooltip>
                  </Stack>
                )}
              </Stack>
            ))}
          </Box>
        )}
      </Card>

      {facilityDialog && <FacilityDialog facility={facilityDialog.facility} onClose={() => setFacilityDialog(null)} />}
      <SpecialtiesCard canManage={canManage} />

      {routesFor && <RoutesDialog location={routesFor} locations={all} onClose={() => setRoutesFor(null)} />}
      {locationDialog && facility && (
        <LocationDialog
          facilityId={facility.id}
          locations={all}
          location={locationDialog.location}
          defaultParentId={locationDialog.parentId}
          onClose={() => setLocationDialog(null)}
        />
      )}
    </>
  );
};
