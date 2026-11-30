import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import GppMaybeIcon from "@mui/icons-material/GppMaybe";
import GroupIcon from "@mui/icons-material/Group";
import HistoryIcon from "@mui/icons-material/History";
import HotelIcon from "@mui/icons-material/Hotel";
import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Grid,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import { PageHeader } from "../../components/common/PageHeader";
import { api } from "../../services/http/client";
import { formatMoney } from "../../utils/money";
import { actionLabel, actorName, isWarningAction, useAuditLogs } from "../audit/audit.api";
import { useAuth } from "../auth/auth-context";
import { useRoles } from "../users/roles.api";

const todayStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

const StatCard = ({ label, value, icon, loading }: { label: string; value: ReactNode; icon: ReactNode; loading?: boolean }) => (
  <Card sx={{ height: "100%" }}>
    <CardContent>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: "action.hover", color: "primary.main", display: "flex" }}>{icon}</Box>
        <Box>
          <Typography variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography variant="h5">{loading ? <Skeleton width={48} /> : value}</Typography>
        </Box>
      </Stack>
    </CardContent>
  </Card>
);

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

interface DashboardStats {
  activeVisits: number | null;
  appointmentsToday: number | null;
  totalBeds: number | null;
  occupiedBeds: number | null;
  // Only for staff with a billing privilege.
  revenueToday: { amountMinor: number; currency: string } | null;
}

export const DashboardPage = () => {
  const { user, can, location } = useAuth();
  const canUsers = can("users.read");
  const canRoles = can("roles.read");
  const canAudit = can("audit.read");

  const staff = useQuery({
    queryKey: ["dashboard", "staff-count"],
    queryFn: () => api.getPage("/users", { pageSize: 1, status: "active" }),
    enabled: canUsers,
  });
  
  // Figures are per facility, so they need a location. Each is null when the user may not see it.
  const stats = useQuery({
    queryKey: ["dashboard", "stats", location?.id],
    queryFn: () => api.get<DashboardStats>("/dashboard/stats"),
    enabled: !!location,
  });
  const s = stats.data;

  const roles = useRoles();
  const failedToday = useAuditLogs({ page: 1, pageSize: 1, action: "auth.login.failed", from: todayStart() }, canAudit);
  const recent = useAuditLogs({ page: 1, pageSize: 8 }, canAudit);

  return (
    <>
      <PageHeader title={`${greeting()}, ${user?.givenName}`} subtitle="Hospital administration overview" />

      {s && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          {s.activeVisits !== null && (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard label="Active Patients (in hospital)" value={s.activeVisits} icon={<GroupIcon />} loading={false} />
            </Grid>
          )}
          {s.appointmentsToday !== null && (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard label="Appointments Today" value={s.appointmentsToday} icon={<HistoryIcon />} loading={false} />
            </Grid>
          )}
          {s.totalBeds !== null && (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard label="Bed Occupancy" value={`${s.occupiedBeds} / ${s.totalBeds}`} icon={<HotelIcon />} loading={false} />
            </Grid>
          )}
          {s.revenueToday && (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <StatCard
                label="Revenue Today"
                value={formatMoney(s.revenueToday.amountMinor, s.revenueToday.currency)}
                icon={<AttachMoneyIcon />}
                loading={false}
              />
            </Grid>
          )}
        </Grid>
      )}

      <Typography variant="h6" sx={{ mb: 1, mt: 3, fontWeight: 600 }}>Administration & Security</Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {canUsers && (
          <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
            <StatCard label="Active staff accounts" value={staff.data?.meta.total} icon={<GroupIcon />} loading={staff.isPending} />
          </Grid>
        )}
        {canRoles && (
          <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
            <StatCard label="Roles" value={roles.data?.length} icon={<AdminPanelSettingsIcon />} loading={roles.isPending} />
          </Grid>
        )}
        {canAudit && (
          <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
            <StatCard
              label="Failed sign-ins today"
              value={failedToday.data?.meta.total}
              icon={<GppMaybeIcon />}
              loading={failedToday.isPending}
            />
          </Grid>
        )}
      </Grid>

      <Grid container spacing={2}>
        {canAudit && (
          <Grid size={{ xs: 12, lg: 8 }}>
            <Card sx={{ height: "100%" }}>
              <CardHeader
                title="Recent activity"
                titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
                action={
                  <Button component={RouterLink} to="/admin/audit" startIcon={<HistoryIcon />} size="small">
                    Audit log
                  </Button>
                }
              />
              <List dense sx={{ pt: 0 }}>
                {recent.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <ListItem key={i}>
                      <ListItemText primary={<Skeleton />} secondary={<Skeleton width="40%" />} />
                    </ListItem>
                  ))}
                {recent.data?.data.map((log) => (
                  <ListItem
                    key={log.id}
                    secondaryAction={
                      <Typography variant="caption" color="text.secondary">
                        {new Date(log.occurredAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </Typography>
                    }
                  >
                    <ListItemText
                      primary={
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                          <span>{actorName(log)}</span>
                          <Chip
                            size="small"
                            variant="outlined"
                            label={actionLabel(log.action)}
                            color={isWarningAction(log.action) ? "warning" : "default"}
                          />
                        </Stack>
                      }
                      secondary={new Date(log.occurredAt).toLocaleDateString()}
                    />
                  </ListItem>
                ))}
                {recent.data?.data.length === 0 && (
                  <ListItem>
                    <ListItemText secondary="No activity yet." />
                  </ListItem>
                )}
              </List>
            </Card>
          </Grid>
        )}

        {can("roles.manage") && (
          <Grid size={{ xs: 12, lg: 4 }}>
            <Card sx={{ height: "100%" }}>
              <CardHeader title="Quick actions" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Stack spacing={1}>
                  <Button variant="outlined" component={RouterLink} to="/admin/roles/new">
                    Create a role
                  </Button>
                  <Button variant="outlined" component={RouterLink} to="/admin/roles/new?template=doctor">
                    Create a Doctor role from template
                  </Button>
                  <Button variant="outlined" component={RouterLink} to="/admin/roles/new?template=nurse">
                    Create a Nurse role from template
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        )}
      </Grid>
    </>
  );
};
