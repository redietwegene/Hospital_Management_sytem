import CampaignIcon from "@mui/icons-material/Campaign";
import MonitorHeartIcon from "@mui/icons-material/MonitorHeart";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SendIcon from "@mui/icons-material/Send";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  FormControlLabel,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useNow } from "../../../hooks/useDebounced";
import { errorMessage } from "../../../services/http/errors";
import type { LocationService, QueueItem } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { ageLabel, fullName, sexLabel } from "../../patients/patients.api";
import { serviceLabel } from "../../settings/location-services";
import { CompleteDialog } from "../components/CompleteDialog";
import { EmergencyAdmitDialog } from "../components/EmergencyAdmitDialog";
import {
  receivesEmergencies,
  triageInfo,
  useCancelEntry,
  useQueue,
  useQueueAction,
  waitLabel,
  type QueueAction,
} from "../registration.api";
import { canServe } from "../service-permissions";

const STATUS_LABELS = { waiting: "Waiting", called: "Called", in_progress: "With staff", completed: "Done", cancelled: "Removed" };

export const QueuePage = () => {
  const { location, can, user } = useAuth();
  const navigate = useNavigate();
  const notify = useNotify();
  const now = useNow();
  const services = (location?.services ?? []).filter((s) => canServe(can, s));
  const [service, setService] = useState<LocationService | "all">("all");
  const queue = useQueue(location?.id, service === "all" ? undefined : service);
  const action = useQueueAction();
  const cancel = useCancelEntry();
  const [completing, setCompleting] = useState<QueueItem | null>(null);
  const [removing, setRemoving] = useState<QueueItem | null>(null);
  const [removeReason, setRemoveReason] = useState("Left without being seen");
  const [menu, setMenu] = useState<{ anchor: HTMLElement; entry: QueueItem } | null>(null);
  const [onlyMine, setOnlyMine] = useState(false);
  const [admitting, setAdmitting] = useState(false);

  if (!location) return <Alert severity="info">Choose your location to see its queue.</Alert>;
  if (services.length === 0) {
    return (
      <Alert severity="info">
        {location.services.length === 0
          ? `${location.name} has no services set up, so it has no queue.`
          : `You don't have privileges for the services at ${location.name}.`}
      </Alert>
    );
  }

  const run = async (entry: QueueItem, act: QueueAction) => {
    try {
      await action.mutateAsync({ entryId: entry.id, action: act });
      if (act === "call") notify(`Calling ${fullName(entry.patient)}`, "info");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  // Where the work for a queue step is done, if it has its own screen.
  const workScreen = (entry: QueueItem) => {
    if (entry.service === "consultation" && can("clinical.read")) return `/consultation/${entry.visitId}?entry=${entry.id}`;
    if (entry.service === "sample_collection" || entry.service === "laboratory") return "/worklist/laboratory";
    if (entry.service === "radiology") return "/worklist/imaging";
    return null;
  };

  // Triage opens the triage form, consultation the doctor's screen, lab / radiology their worklist;
  // other services finish with "Done / send on".
  const startWork = async (entry: QueueItem) => {
    if (entry.status !== "in_progress") {
      try {
        await action.mutateAsync({ entryId: entry.id, action: "start" });
      } catch (err) {
        notify(errorMessage(err), "error");
        return;
      }
    }
    const screen = workScreen(entry);
    if (entry.service === "triage" || entry.service === "emergency") navigate(`/triage/${entry.visitId}?entry=${entry.id}`);
    else if (screen) navigate(screen);
    else setCompleting({ ...entry, status: "in_progress" });
  };

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await cancel.mutateAsync({ entryId: removing.id, reason: removeReason.trim() || "Removed" });
      notify(`${fullName(removing.patient)} removed from the queue`);
    } catch (err) {
      notify(errorMessage(err), "error");
    } finally {
      setRemoving(null);
    }
  };

  const all = queue.data ?? [];
  const mineCount = all.filter((e) => e.assignedTo?.id === user?.id).length;
  const items = onlyMine ? all.filter((e) => e.assignedTo?.id === user?.id) : all;
  const assigneeName = (a: NonNullable<QueueItem["assignedTo"]>) =>
    a.id === user?.id ? "For you" : `For ${[a.title, a.givenName, a.familyName].filter(Boolean).join(" ")}`;

  return (
    <>
      <PageHeader
        title={`Queue — ${location.name}`}
        subtitle="Most urgent first, then your assigned patients, then longest waiting. Updates automatically."
        actions={
          <>
            {mineCount > 0 && (
              <FormControlLabel
                control={<Switch checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />}
                label={`Only mine (${mineCount})`}
              />
            )}
            {can("emergency.register") && receivesEmergencies(location.services) && (
              <Button variant="contained" color="error" onClick={() => setAdmitting(true)}>
                New emergency patient
              </Button>
            )}
          </>
        }
      />

      {services.length > 1 && (
        <Tabs value={service} onChange={(_e, v) => setService(v)} sx={{ mb: 2 }}>
          <Tab value="all" label="All" />
          {services.map((s) => (
            <Tab key={s} value={s} label={serviceLabel(s)} />
          ))}
        </Tabs>
      )}

      <Card>
        {queue.isFetching && !queue.isPending && <LinearProgress />}
        {queue.isPending ? (
          <Loading />
        ) : queue.isError ? (
          <Box sx={{ p: 2 }}>
            <LoadError error={queue.error} onRetry={() => queue.refetch()} />
          </Box>
        ) : items.length === 0 ? (
          <Typography color="textSecondary" sx={{ p: 6, textAlign: "center" }}>
            Nobody is waiting.
          </Typography>
        ) : (
          items.map((entry, index) => {
            const triage = triageInfo(entry.priority);
            // Once triaged, an emergency patient kept by the doctor is finished with "Done / send on".
            const isTriage =
              (entry.service === "triage" || entry.service === "emergency") &&
              !(entry.status === "in_progress" && entry.visit.triageCategory);
            return (
              <Stack
                key={entry.id}
                direction={{ xs: "column", sm: "row" }}
                spacing={2}
                sx={{
                  p: 2,
                  alignItems: { sm: "center" },
                  borderBottom: index < items.length - 1 ? 1 : 0,
                  borderColor: "divider",
                  borderLeft: 6,
                  borderLeftColor: triage ? `${triage.color}.main` : "divider",
                  bgcolor: entry.status === "in_progress" ? "action.hover" : undefined,
                }}
              >
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ fontWeight: 700 }}>{fullName(entry.patient)}</Typography>
                    {entry.patient.isUnknown && <Chip size="small" variant="outlined" color="warning" label="Details to complete" />}
                    {triage && <Chip size="small" color={triage.color} label={triage.label} />}
                    {entry.visit.type === "emergency" && !triage && <Chip size="small" color="error" label="Emergency" />}
                    {entry.awaitingPayment ? (
                      <Chip size="small" color="warning" label="Waiting for payment" />
                    ) : (
                      <Chip size="small" variant="outlined" label={STATUS_LABELS[entry.status]} />
                    )}
                    {services.length > 1 && <Chip size="small" variant="outlined" label={serviceLabel(entry.service)} />}
                    {entry.shared && <Chip size="small" variant="outlined" label={`Shared: ${entry.sharedQueueName}`} />}
                    {entry.specialty && <Chip size="small" variant="outlined" label={`Needs ${entry.specialty.name}`} />}
                    {entry.assignedTo && (
                      <Chip
                        size="small"
                        color={entry.assignedTo.id === user?.id ? "primary" : "default"}
                        label={assigneeName(entry.assignedTo)}
                      />
                    )}
                  </Stack>
                  <Typography variant="body2" color="textSecondary">
                    {entry.patient.mrn} · {ageLabel(entry.patient)} · {sexLabel(entry.patient.sex)}
                    {entry.fromLocation && ` · from ${entry.fromLocation.name}`}
                  </Typography>
                  {entry.awaitingPayment && (
                    <Typography variant="body2" color="warning" sx={{ mt: 0.5, fontWeight: 600 }}>
                      Next: pay at Cashier
                    </Typography>
                  )}
                  {entry.note && (
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      Note: {entry.note}
                    </Typography>
                  )}
                </Box>
                <Typography variant="body2" sx={{ minWidth: 90, fontWeight: 600 }} title="Waiting time">
                  {waitLabel(entry.enteredAt, now)}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ flexShrink: 0, alignItems: "center" }}>
                  {entry.status === "waiting" && (
                    <Button
                      startIcon={<CampaignIcon />}
                      variant="outlined"
                      onClick={() => run(entry, "call")}
                      disabled={action.isPending || entry.awaitingPayment}
                    >
                      Call
                    </Button>
                  )}
                  {entry.status === "in_progress" && entry.service === "consultation" && workScreen(entry) ? (
                    <Button startIcon={<PlayArrowIcon />} variant="contained" onClick={() => navigate(workScreen(entry)!)}>
                      Continue
                    </Button>
                  ) : entry.status === "in_progress" && !isTriage ? (
                    <Button startIcon={<SendIcon />} variant="contained" onClick={() => setCompleting(entry)}>
                      Done / send on
                    </Button>
                  ) : (
                    <Button
                      startIcon={isTriage ? <MonitorHeartIcon /> : <PlayArrowIcon />}
                      variant="contained"
                      onClick={() => startWork(entry)}
                      disabled={action.isPending || entry.awaitingPayment}
                    >
                      {isTriage ? (entry.status === "in_progress" ? "Continue triage" : "Triage") : "Start"}
                    </Button>
                  )}
                  <IconButton onClick={(e) => setMenu({ anchor: e.currentTarget, entry })} aria-label="More actions">
                    <MoreVertIcon />
                  </IconButton>
                </Stack>
              </Stack>
            );
          })
        )}
      </Card>

      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(null)}>
        {menu && (menu.entry.service === "triage" || menu.entry.service === "emergency") && menu.entry.status === "in_progress" && (
          <MenuItem
            onClick={() => {
              navigate(`/triage/${menu.entry.visitId}?entry=${menu.entry.id}`);
              setMenu(null);
            }}
          >
            Record vitals / triage
          </MenuItem>
        )}
        {menu &&
          (menu.entry.service === "consultation" || menu.entry.service === "emergency") &&
          menu.entry.status === "in_progress" &&
          can("clinical.read") && (
            <MenuItem
              onClick={() => {
                navigate(`/consultation/${menu.entry.visitId}?entry=${menu.entry.id}`);
                setMenu(null);
              }}
            >
              Notes, diagnosis & orders
            </MenuItem>
          )}
        {menu && menu.entry.status === "in_progress" && menu.entry.service === "consultation" && (
          <MenuItem
            onClick={() => {
              setCompleting(menu.entry);
              setMenu(null);
            }}
          >
            Done / send on
          </MenuItem>
        )}
        {menu && menu.entry.status !== "waiting" && (
          <MenuItem
            onClick={() => {
              run(menu.entry, "requeue");
              setMenu(null);
            }}
          >
            Back to waiting
          </MenuItem>
        )}
        {menu && menu.entry.awaitingPayment && can("billing.payments.collect") && (
          <MenuItem
            onClick={() => {
              navigate(`/cashier?visit=${menu.entry.visitId}`);
              setMenu(null);
            }}
          >
            Take payment
          </MenuItem>
        )}
        {menu && (
          <MenuItem
            onClick={() => {
              navigate(`/patients/${menu.entry.patient.id}`);
              setMenu(null);
            }}
          >
            Open patient
          </MenuItem>
        )}
        {menu && (
          <MenuItem
            onClick={() => {
              setRemoving(menu.entry);
              setMenu(null);
            }}
            sx={{ color: "error.main" }}
          >
            Remove from queue
          </MenuItem>
        )}
      </Menu>

      {completing && <CompleteDialog entry={completing} onClose={() => setCompleting(null)} />}
      {admitting && <EmergencyAdmitDialog onClose={() => setAdmitting(false)} />}

      <Dialog open={!!removing} onClose={() => setRemoving(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Remove from queue?</DialogTitle>
        <DialogContent>
          <TextField
            label="Reason"
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            sx={{ mt: 1 }}
            autoFocus
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmRemove} loading={cancel.isPending}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
