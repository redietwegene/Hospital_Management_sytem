import PersonAddIcon from "@mui/icons-material/PersonAdd";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  Button,
  Card,
  Chip,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router";
import { PageHeader } from "../../../components/common/PageHeader";
import { useDebounced } from "../../../hooks/useDebounced";
import { LoadError, Loading } from "../../../components/common/QueryState";
import type { Profession, StaffUser, UserStatus } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { useRoles } from "../roles.api";
import { professionLabel, PROFESSIONS, STATUS_LABELS, useStaff } from "../users.api";

const StatusChip = ({ user }: { user: StaffUser }) => {
  if (user.status !== "active") return <Chip size="small" label={STATUS_LABELS[user.status]} />;
  if (user.mustChangePassword) return <Chip size="small" label="Awaiting first sign-in" variant="outlined" />;
  return <Chip size="small" label="Active" variant="outlined" color="success" />;
};

export const StaffPage = () => {
  const { can } = useAuth();
  const navigate = useNavigate();
  const roles = useRoles();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<UserStatus | "">("");
  const [roleId, setRoleId] = useState("");
  const [profession, setProfession] = useState<Profession | "">("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const debouncedSearch = useDebounced(search.trim());

  const staff = useStaff({
    page: page + 1,
    pageSize,
    search: debouncedSearch || undefined,
    status: status || undefined,
    roleId: roleId || undefined,
    profession: profession || undefined,
  });

  return (
    <>
      <PageHeader
        title="Staff accounts"
        subtitle="Everyone who signs in: their roles decide what they can do, their locations decide where they work."
        actions={
          can("users.create") && (
            <Button variant="contained" startIcon={<PersonAddIcon />} component={RouterLink} to="/admin/staff/new">
              Add staff
            </Button>
          )
        }
      />
      <Card>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ p: 2 }}>
          <TextField
            placeholder="Search name, username or email"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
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
          <TextField
            select
            label="Role"
            value={roleId}
            onChange={(e) => {
              setRoleId(e.target.value);
              setPage(0);
            }}
            sx={{ minWidth: { md: 200 } }}
          >
            <MenuItem value="">All roles</MenuItem>
            {roles.data?.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                {r.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Profession"
            value={profession}
            onChange={(e) => {
              setProfession(e.target.value as Profession | "");
              setPage(0);
            }}
            sx={{ minWidth: { md: 180 } }}
          >
            <MenuItem value="">All</MenuItem>
            {PROFESSIONS.map((p) => (
              <MenuItem key={p.key} value={p.key}>
                {p.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as UserStatus | "");
              setPage(0);
            }}
            sx={{ minWidth: { md: 160 } }}
          >
            <MenuItem value="">All</MenuItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        {staff.isFetching && !staff.isPending && <LinearProgress />}
        {staff.isPending ? (
          <Loading />
        ) : staff.isError ? (
          <Box sx={{ p: 2 }}>
            <LoadError error={staff.error} onRetry={() => staff.refetch()} />
          </Box>
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell>Roles</TableCell>
                    <TableCell>Locations</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Last sign-in</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {staff.data.data.map((user) => (
                    <TableRow key={user.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/admin/staff/${user.id}`)}>
                      <TableCell>
                        <Typography sx={{ fontWeight: 600 }}>
                          {[user.title, user.givenName, user.familyName].filter(Boolean).join(" ")}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {[user.username, professionLabel(user.profession), user.specialty?.name].filter(Boolean).join(" · ")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                          {user.roles.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">
                              None
                            </Typography>
                          ) : (
                            user.roles.map((r) => <Chip key={r.id} size="small" label={r.name} />)
                          )}
                          {user.extraPermissions.length > 0 && (
                            <Chip size="small" variant="outlined" label={`+${user.extraPermissions.length} extra`} />
                          )}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color={user.allLocations || user.locations.length ? "text.primary" : "text.secondary"}>
                          {user.allLocations
                            ? "All locations"
                            : user.locations.length === 0
                              ? "None"
                              : user.locations.map((l) => l.name).join(", ")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <StatusChip user={user} />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "Never"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {staff.data.data.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 6, color: "text.secondary" }}>
                        No staff found.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={staff.data.meta.total}
              page={page}
              onPageChange={(_e, next) => setPage(next)}
              rowsPerPage={pageSize}
              onRowsPerPageChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              rowsPerPageOptions={[25, 50, 100]}
            />
          </>
        )}
      </Card>
    </>
  );
};
