import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  InputAdornment,
  LinearProgress,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useNow } from "../../../hooks/useDebounced";
import { api } from "../../../services/http/client";
import type { LocationService, Profession } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { serviceLabel } from "../../settings/location-services";
import { professionLabel } from "../users.api";

interface BoardPerson {
  id: string;
  title: string | null;
  givenName: string;
  familyName: string;
  profession: Profession | null;
  specialty: { id: string; name: string } | null;
  roles: string[];
  lastActiveAt?: string;
}

interface BoardLocation {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  services: LocationService[];
  isLoginLocation: boolean;
  specialty: { id: string; name: string } | null;
  onDuty: BoardPerson[];
  assigned: BoardPerson[];
}

interface StaffBoard {
  onDutyMinutes: number;
  facilities: { id: string; name: string; locations: BoardLocation[] }[];
}

const personName = (p: BoardPerson) => [p.title, p.givenName, p.familyName].filter(Boolean).join(" ");
// Profession and specialty for clinicians, otherwise their roles (e.g. "Receptionist").
const personRole = (p: BoardPerson) =>
  [professionLabel(p.profession), p.specialty?.name].filter(Boolean).join(" · ") || p.roles.join(", ");

const matches = (p: BoardPerson, term: string) =>
  !term || `${personName(p)} ${personRole(p)}`.toLowerCase().includes(term);

const Person = ({ person, onDuty, now }: { person: BoardPerson; onDuty: boolean; now: number }) => (
  <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", py: 0.5 }}>
    <FiberManualRecordIcon sx={{ fontSize: 10, mt: 0.75, color: onDuty ? "success.main" : "action.disabled" }} />
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: onDuty ? 600 : 400 }} noWrap>
        {personName(person)}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div" noWrap>
        {personRole(person) || "Staff"}
        {onDuty && person.lastActiveAt && ` · active ${Math.max(0, Math.round((now - new Date(person.lastActiveAt).getTime()) / 60000))} min ago`}
      </Typography>
    </Box>
  </Stack>
);

// Who is working where right now, and who is assigned to each place. Visible to everyone.
export const StaffBoardPage = () => {
  const { location } = useAuth();
  const now = useNow(30_000);
  const [search, setSearch] = useState("");
  const [onlyOnDuty, setOnlyOnDuty] = useState(false);
  const board = useQuery({
    queryKey: ["staff-board"],
    queryFn: () => api.get<StaffBoard>("/staff-board"),
    refetchInterval: 30_000,
  });

  if (board.isPending) return <Loading />;
  if (board.isError) return <LoadError error={board.error} onRetry={() => board.refetch()} />;

  const term = search.trim().toLowerCase();
  const multipleFacilities = board.data.facilities.length > 1;

  return (
    <>
      <PageHeader
        title="Who's on duty"
        subtitle={`Green: signed in and active there in the last ${board.data.onDutyMinutes} minutes. Grey: assigned there but not signed in.`}
      />
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2, alignItems: { sm: "center" } }}>
        <TextField
          placeholder="Find a person, profession or specialty"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ maxWidth: { sm: 360 } }}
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
        <FormControlLabel
          control={<Switch checked={onlyOnDuty} onChange={(e) => setOnlyOnDuty(e.target.checked)} />}
          label="Only on duty"
        />
      </Stack>
      {board.isFetching && <LinearProgress sx={{ mb: 1 }} />}

      {board.data.facilities.map((facility) => {
        const byId = new Map(facility.locations.map((l) => [l.id, l]));
        const cards = facility.locations
          .map((l) => ({
            ...l,
            onDuty: l.onDuty.filter((p) => matches(p, term)),
            assigned: onlyOnDuty ? [] : l.assigned.filter((p) => matches(p, term)),
            groupName: l.parentId ? byId.get(l.parentId)?.name : undefined,
          }))
          // Hide empty places while searching or filtering; otherwise show every sign-in location.
          .filter((l) => (term || onlyOnDuty ? l.onDuty.length + l.assigned.length > 0 : l.isLoginLocation || l.onDuty.length + l.assigned.length > 0))
          .sort((a, b) => (a.groupName ?? a.name).localeCompare(b.groupName ?? b.name) || a.name.localeCompare(b.name));

        return (
          <Box key={facility.id} sx={{ mb: 3 }}>
            {multipleFacilities && (
              <Typography variant="h6" sx={{ mb: 1 }}>
                {facility.name}
              </Typography>
            )}
            {cards.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 4 }}>
                Nobody matches.
              </Typography>
            )}
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" } }}>
              {cards.map((l) => (
                <Card key={l.id} sx={{ borderColor: l.id === location?.id ? "text.primary" : undefined, borderWidth: l.id === location?.id ? 2 : 1 }}>
                  <CardContent>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                      <Typography sx={{ fontWeight: 700, flexGrow: 1 }} noWrap>
                        {l.name}
                      </Typography>
                      {l.id === location?.id && <Chip size="small" label="You are here" color="primary" />}
                    </Stack>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
                      {[l.groupName && `in ${l.groupName}`, l.specialty?.name, l.services.map(serviceLabel).join(", ")]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </Typography>
                    {l.onDuty.length === 0 && l.assigned.length === 0 && (
                      <Typography variant="body2" color="text.secondary">
                        Nobody on duty
                      </Typography>
                    )}
                    {l.onDuty.map((p) => (
                      <Person key={p.id} person={p} onDuty now={now} />
                    ))}
                    {l.assigned.map((p) => (
                      <Person key={p.id} person={p} onDuty={false} now={now} />
                    ))}
                  </CardContent>
                </Card>
              ))}
            </Box>
          </Box>
        );
      })}
    </>
  );
};
