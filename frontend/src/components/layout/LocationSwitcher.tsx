import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PlaceIcon from "@mui/icons-material/Place";
import { Button, ListItemIcon, ListItemText, ListSubheader, Menu, MenuItem, Typography } from "@mui/material";
import { useState } from "react";
import { useAuth } from "../../modules/auth/auth-context";
import { errorMessage } from "../../services/http/errors";
import { useNotify } from "../common/notifier-context";

// Top-bar control showing where the user is working, with a menu to switch.
export const LocationSwitcher = () => {
  const { location, locations, selectLocation } = useAuth();
  const notify = useNotify();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [switching, setSwitching] = useState(false);

  const canSwitch = locations.length > 0 && (locations.length > 1 || !location);
  const multipleFacilities = new Set(locations.map((l) => l.facility.id)).size > 1;

  if (!location && locations.length === 0) return null;

  const choose = async (id: string) => {
    setAnchor(null);
    if (id === location?.id) return;
    setSwitching(true);
    try {
      await selectLocation(id);
      notify(`Now working at ${locations.find((l) => l.id === id)?.name}`, "info");
    } catch (err) {
      notify(errorMessage(err), "error");
    } finally {
      setSwitching(false);
    }
  };

  return (
    <>
      <Button
        color={location ? "inherit" : "primary"}
        variant={location ? "outlined" : "contained"}
        size="small"
        startIcon={<PlaceIcon />}
        endIcon={canSwitch ? <ExpandMoreIcon /> : undefined}
        onClick={canSwitch ? (e) => setAnchor(e.currentTarget) : undefined}
        loading={switching}
        sx={{
          maxWidth: { xs: 180, sm: 340 },
          cursor: canSwitch ? "pointer" : "default",
          ...(location && { borderColor: "divider", bgcolor: "action.hover", "& .MuiButton-startIcon": { color: "primary.main" } }),
        }}
        aria-label="Current location"
      >
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
          {location ? location.name : "Select Location"}
        </Typography>
        {location && multipleFacilities && (
          <Typography variant="body2" noWrap color="text.secondary" sx={{ ml: 0.75, display: { xs: "none", md: "block" } }}>
            · {location.facility.name}
          </Typography>
        )}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { maxHeight: 420 } } }}>
        <ListSubheader>Switch location</ListSubheader>
        {locations.map((l) => (
          <MenuItem key={l.id} selected={location ? l.id === location.id : false} onClick={() => choose(l.id)}>
            <ListItemIcon>{location && l.id === location.id && <CheckIcon fontSize="small" />}</ListItemIcon>
            <ListItemText primary={l.name} secondary={multipleFacilities ? l.facility.name : undefined} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};
