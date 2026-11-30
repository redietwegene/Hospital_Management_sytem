import PlaceIcon from "@mui/icons-material/Place";
import {
  Alert,
  Box,
  Button,
  Chip,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Stack,
  TextField,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { errorMessage } from "../../../services/http/errors";
import type { SessionLocation } from "../../../types/api";
import { serviceLabel } from "../../settings/location-services";
import { useAuth } from "../auth-context";
import { AuthLayout } from "./AuthLayout";

export const SelectLocationPage = () => {
  const { locations, location: current, selectLocation, logout, user } = useAuth();
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const from = (routerLocation.state as { from?: string } | null)?.from;
  const term = search.trim().toLowerCase();
  const visible = locations.filter(
    (l) => !term || l.name.toLowerCase().includes(term) || l.code.toLowerCase().includes(term),
  );
  const byFacility = new Map<string, SessionLocation[]>();
  for (const l of visible) byFacility.set(l.facility.name, [...(byFacility.get(l.facility.name) ?? []), l]);
  const showFacilities = new Set(locations.map((l) => l.facility.id)).size > 1;

  const choose = async (id: string) => {
    setError(null);
    setPending(id);
    try {
      await selectLocation(id);
      navigate(from && from !== "/select-location" ? from : "/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <AuthLayout title="Where are you working?" subtitle={`Signed in as ${user?.givenName} ${user?.familyName}`}>
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {locations.length === 0 && (
          <Alert severity="info">You are not assigned to any location. Ask your administrator to assign one.</Alert>
        )}
        {locations.length > 6 && (
          <TextField
            placeholder="Search locations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
        )}
        <Box sx={{ maxHeight: 420, overflowY: "auto", mx: -1 }}>
          {[...byFacility.entries()].map(([facility, items]) => (
            <List key={facility} dense subheader={showFacilities ? <ListSubheader>{facility}</ListSubheader> : undefined}>
              {items.map((l) => (
                <ListItemButton
                  key={l.id}
                  selected={current?.id === l.id}
                  disabled={!!pending}
                  onClick={() => choose(l.id)}
                  sx={{ borderRadius: 2, mb: 0.5, border: 1, borderColor: "divider" }}
                >
                  <ListItemIcon sx={{ minWidth: 36 }}>
                    <PlaceIcon />
                  </ListItemIcon>
                  <ListItemText
                    primary={l.name}
                    secondary={
                      l.services.length > 0 && (
                        <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                          {l.services.map((s) => (
                            <Chip key={s} size="small" label={serviceLabel(s)} variant="outlined" component="span" />
                          ))}
                        </Box>
                      )
                    }
                  />
                </ListItemButton>
              ))}
            </List>
          ))}
        </Box>
        <Stack direction="row" sx={{ justifyContent: "space-between" }}>
          {current ? <Button onClick={() => navigate(-1)}>Cancel</Button> : <span />}
          <Button onClick={() => logout()}>Sign out</Button>
        </Stack>
      </Stack>
    </AuthLayout>
  );
};
