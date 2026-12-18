import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  FormControlLabel,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { type FormEvent, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import {
  type Gateway,
  PLACEHOLDERS,
  type SmsStatus,
  TEMPLATE_LABELS,
  type TemplateType,
  type Templates,
  useGateway,
  useOutbox,
  useRetrySms,
  useSaveGateway,
  useSaveTemplates,
  useSendTest,
  useTemplates,
} from "../notifications.api";

export const SmsSettingsPage = () => {
  const [tab, setTab] = useState<"gateway" | "messages" | "outbox">("gateway");
  return (
    <>
      <PageHeader title="SMS messages" subtitle="Appointment confirmations and reminders, and 'results ready' messages to patients." />
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="gateway" label="Gateway" />
        <Tab value="messages" label="Message texts" />
        <Tab value="outbox" label="Outbox" />
      </Tabs>
      {tab === "gateway" ? <GatewayTab /> : tab === "messages" ? <MessagesTab /> : <OutboxTab />}
    </>
  );
};

// ─── Gateway ───

const GatewayTab = () => {
  const gateway = useGateway();
  if (gateway.isPending) return <Loading />;
  if (gateway.isError) return <LoadError error={gateway.error} onRetry={() => gateway.refetch()} />;
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <GatewayForm key={JSON.stringify(gateway.data)} saved={gateway.data} />
      </Grid>
      <Grid size={{ xs: 12, lg: 4 }}>
        <TestCard mode={gateway.data.mode} />
      </Grid>
    </Grid>
  );
};

const GatewayForm = ({ saved }: { saved: Gateway }) => {
  const notify = useNotify();
  const save = useSaveGateway();
  const [form, setForm] = useState({ ...saved, headers: saved.headers.map((h) => ({ name: h.name, value: "", hasValue: h.hasValue })) });
  const [apiKey, setApiKey] = useState("");
  const [removeKey, setRemoveKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm({ ...form, [key]: value });
  const http = form.mode === "http";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        mode: form.mode,
        method: form.method,
        url: form.url.trim(),
        bodyFormat: form.bodyFormat,
        body: form.body,
        headers: form.headers.filter((h) => h.name.trim()).map((h) => ({ name: h.name.trim(), value: h.value })),
        apiKey: removeKey ? null : apiKey,
        senderId: form.senderId.trim(),
        countryCode: form.countryCode.trim(),
        successContains: form.successContains,
      });
      setApiKey("");
      setRemoveKey(false);
      notify("SMS gateway saved");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Card component="form" onSubmit={submit}>
      <CardHeader title="How messages are sent" subheader="Most SMS gateways accept a web request: copy the URL and format from your provider's documentation." slotProps={{ title: { variant: "subtitle1" } }} />
      <CardContent sx={{ pt: 0 }}>
        <Stack spacing={2}>
          {error && <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>{error}</Alert>}
          <ToggleButtonGroup exclusive value={form.mode} onChange={(_e, v) => v && set("mode", v)} size="small" aria-label="Sending">
            <ToggleButton value="off">Off</ToggleButton>
            <ToggleButton value="test">Test mode (record only)</ToggleButton>
            <ToggleButton value="http">Send through gateway</ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="body2" color="textSecondary">
            {form.mode === "off"
              ? "No messages are created."
              : form.mode === "test"
                ? "Messages are written to the outbox but not sent — check the texts before going live."
                : "Messages are sent in the background and retried if the gateway can't be reached."}
          </Typography>

          <Grid container spacing={2}>
            <Grid size={{ xs: 4, sm: 3 }}>
              <TextField select label="Method" value={form.method} onChange={(e) => set("method", e.target.value as "GET" | "POST")} disabled={!http}>
                <MenuItem value="POST">POST</MenuItem>
                <MenuItem value="GET">GET</MenuItem>
              </TextField>
            </Grid>
            <Grid size={{ xs: 8, sm: 9 }}>
              <TextField label="Gateway URL" value={form.url} onChange={(e) => set("url", e.target.value)} disabled={!http} placeholder="https://sms.example.com/send?to={to}&text={message}" />
            </Grid>
            {form.method === "POST" && (
              <>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField select label="Body format" value={form.bodyFormat} onChange={(e) => set("bodyFormat", e.target.value as "json" | "form")} disabled={!http}>
                    <MenuItem value="json">JSON</MenuItem>
                    <MenuItem value="form">Form fields</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 9 }}>
                  <TextField
                    label="Body"
                    value={form.body}
                    onChange={(e) => set("body", e.target.value)}
                    disabled={!http}
                    multiline
                    minRows={2}
                    slotProps={{ htmlInput: { style: { fontFamily: "monospace", fontSize: 13 } } }}
                    placeholder={form.bodyFormat === "json" ? '{"to": "{to}", "text": "{message}"}' : "to={to}&text={message}"}
                  />
                </Grid>
              </>
            )}
            <Grid size={12}>
              <Typography variant="caption" color="textSecondary">
                Use <b>{"{to}"}</b> (phone, international digits), <b>{"{message}"}</b>, <b>{"{sender}"}</b> and <b>{"{apiKey}"}</b> anywhere in the URL, body or headers.
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="API key / password"
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setRemoveKey(false);
                }}
                disabled={!http}
                autoComplete="new-password"
                placeholder={saved.hasApiKey && !removeKey ? "Saved — leave empty to keep" : ""}
                helperText={saved.hasApiKey ? (removeKey ? "Will be removed when you save" : "A key is saved. It is never shown again.") : "Stored securely; used as {apiKey}"}
              />
              {saved.hasApiKey && !removeKey && http && (
                <Button size="small" color="error" onClick={() => setRemoveKey(true)}>
                  Remove saved key
                </Button>
              )}
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField label="Sender name" value={form.senderId} onChange={(e) => set("senderId", e.target.value)} disabled={!http} helperText="As registered with the provider" />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField label="Country code" value={form.countryCode} onChange={(e) => set("countryCode", e.target.value.replace(/\D/g, "").slice(0, 4))} disabled={!http} helperText="e.g. 251: 0911… → 251911…" />
            </Grid>
          </Grid>

          <Box>
            <Typography variant="overline" color="textSecondary" component="div" sx={{ mb: 1.5 }}>
              Headers
            </Typography>
            {form.headers.map((h, i) => (
              <Stack key={i} direction="row" spacing={1} sx={{ mb: 1 }}>
                <TextField label="Name" value={h.name} onChange={(e) => set("headers", form.headers.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} disabled={!http} sx={{ maxWidth: 220 }} />
                <TextField
                  label="Value"
                  type="password"
                  value={h.value}
                  onChange={(e) => set("headers", form.headers.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))}
                  disabled={!http}
                  autoComplete="new-password"
                  placeholder={h.hasValue ? "Saved — leave empty to keep" : "e.g. Bearer {apiKey}"}
                />
                <IconButton onClick={() => set("headers", form.headers.filter((_, n) => n !== i))} disabled={!http} aria-label="Remove header">
                  <DeleteOutlineOutlinedIcon />
                </IconButton>
              </Stack>
            ))}
            <Button size="small" startIcon={<AddIcon />} onClick={() => set("headers", [...form.headers, { name: "", value: "", hasValue: false }])} disabled={!http || form.headers.length >= 10}>
              Add header
            </Button>
          </Box>
          <TextField
            label="Reply must contain (optional)"
            value={form.successContains}
            onChange={(e) => set("successContains", e.target.value)}
            disabled={!http}
            helperText="Some gateways answer 200 even on errors: enter the word their success reply contains, e.g. OK"
          />
          <Box>
            <Button type="submit" variant="contained" loading={save.isPending}>
              Save
            </Button>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
};

const TestCard = ({ mode }: { mode: Gateway["mode"] }) => {
  const send = useSendTest();
  const [to, setTo] = useState("");
  const result = send.data;
  return (
    <Card>
      <CardHeader title="Send a test SMS" subheader="Sends right away with the saved settings and shows what the gateway answered." slotProps={{ title: { variant: "subtitle1" } }} />
      <CardContent sx={{ pt: 0 }}>
        <Stack spacing={2}>
          {mode !== "http" && <Alert severity="info">Choose “Send through gateway” and save first.</Alert>}
          <TextField label="Your phone number" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ htmlInput: { inputMode: "tel" } }} />
          <Button variant="outlined" onClick={() => send.mutate({ to })} disabled={to.replace(/\D/g, "").length < 5 || mode !== "http"} loading={send.isPending}>
            Send test
          </Button>
          {send.isError && <Alert severity="error">{errorMessage(send.error)}</Alert>}
          {result && (
            <Alert severity={result.ok ? "success" : "error"}>
              {result.ok ? `Accepted by the gateway for ${result.to}.` : result.error}
              {result.response && (
                <Typography component="pre" variant="caption" sx={{ whiteSpace: "pre-wrap", wordBreak: "break-all", m: 0, mt: 1 }}>
                  Gateway replied: {result.response}
                </Typography>
              )}
            </Alert>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
};

// ─── Message texts ───

const SAMPLE = { "{patientName}": "Almaz", "{facility}": "St Mary Hospital", "{facilityPhone}": "0115 55 66 77", "{date}": "Tue 3 Mar", "{time}": "09:30" };
const preview = (text: string) => Object.entries(SAMPLE).reduce((t, [k, v]) => t.split(k).join(v), text);

const MessagesTab = () => {
  const templates = useTemplates();
  if (templates.isPending) return <Loading />;
  if (templates.isError) return <LoadError error={templates.error} onRetry={() => templates.refetch()} />;
  return <TemplatesForm key={JSON.stringify(templates.data)} saved={templates.data} />;
};

const TemplatesForm = ({ saved }: { saved: Templates }) => {
  const notify = useNotify();
  const save = useSaveTemplates();
  const [form, setForm] = useState(saved);
  const set = (type: TemplateType, patch: Partial<Templates[TemplateType]>) => setForm({ ...form, [type]: { ...form[type], ...patch } });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await save.mutateAsync(form);
      notify("Message texts saved");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };
  return (
    <Stack component="form" onSubmit={submit} spacing={2}>
      {(Object.keys(TEMPLATE_LABELS) as TemplateType[]).map((type) => {
        const shown = preview(form[type].text);
        const parts = Math.max(1, Math.ceil(shown.length / 160));
        return (
          <Card key={type} sx={{ opacity: form[type].enabled ? 1 : 0.7 }}>
            <CardHeader
              title={TEMPLATE_LABELS[type].title}
              subheader={TEMPLATE_LABELS[type].when}
              slotProps={{ title: { variant: "subtitle1" } }}
              action={<FormControlLabel control={<Switch checked={form[type].enabled} onChange={(e) => set(type, { enabled: e.target.checked })} />} label={form[type].enabled ? "On" : "Off"} />}
            />
            <CardContent sx={{ pt: 0 }}>
              <Stack spacing={1}>
                <TextField value={form[type].text} onChange={(e) => set(type, { text: e.target.value })} multiline minRows={2} disabled={!form[type].enabled} error={!form[type].text.trim()} slotProps={{ htmlInput: { maxLength: 480, "aria-label": `${TEMPLATE_LABELS[type].title} text` } }} />
                <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", alignItems: "center", gap: 0.5 }}>
                  <Typography variant="caption" color="textSecondary" sx={{ mr: 0.5 }}>
                    Insert:
                  </Typography>
                  {PLACEHOLDERS.map((p) => (
                    <Chip key={p} size="small" variant="outlined" label={p} disabled={!form[type].enabled} onClick={() => set(type, { text: `${form[type].text} ${p}`.trim() })} />
                  ))}
                </Stack>
                <Typography variant="caption" color="textSecondary">
                  Example: “{shown}” · {shown.length} characters{parts > 1 ? ` · sent as ${parts} SMS` : ""}
                </Typography>
              </Stack>
            </CardContent>
          </Card>
        );
      })}
      <Box>
        <Button type="submit" variant="contained" loading={save.isPending} disabled={(Object.keys(form) as TemplateType[]).some((t) => !form[t].text.trim())}>
          Save message texts
        </Button>
      </Box>
    </Stack>
  );
};

// ─── Outbox ───

const STATUS: Record<SmsStatus, { label: string; color: "default" | "info" | "success" | "error" }> = {
  queued: { label: "Waiting", color: "info" },
  sent: { label: "Sent", color: "success" },
  failed: { label: "Failed", color: "error" },
  skipped: { label: "Not sent", color: "default" },
};
const TYPE_LABEL: Record<string, string> = { ...Object.fromEntries(Object.entries(TEMPLATE_LABELS).map(([k, v]) => [k, v.title])), test: "Test" };

const OutboxTab = () => {
  const notify = useNotify();
  const [status, setStatus] = useState<SmsStatus | "">("");
  const outbox = useOutbox(status || undefined);
  const retry = useRetrySms();
  return (
    <Card>
      <Stack direction="row" spacing={2} sx={{ p: 2 }}>
        <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value as SmsStatus | "")} sx={{ maxWidth: 200 }}>
          <MenuItem value="">All</MenuItem>
          {Object.entries(STATUS).map(([v, s]) => (
            <MenuItem key={v} value={v}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {outbox.isFetching && !outbox.isPending && <LinearProgress />}
      {outbox.isPending ? (
        <Loading />
      ) : outbox.isError ? (
        <LoadError error={outbox.error} onRetry={() => outbox.refetch()} />
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Created</TableCell>
                <TableCell>Message</TableCell>
                <TableCell>To</TableCell>
                <TableCell>Status</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {outbox.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 5, color: "text.secondary" }}>
                    No messages yet.
                  </TableCell>
                </TableRow>
              )}
              {outbox.data.map((m) => (
                <TableRow key={m.id} hover>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(m.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</TableCell>
                  <TableCell sx={{ maxWidth: 460 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {TYPE_LABEL[m.type]}
                      {m.patient && (
                        <Typography component="span" variant="caption" color="textSecondary">
                          {" "}
                          · {m.patient.givenName} {m.patient.familyName} ({m.patient.mrn})
                        </Typography>
                      )}
                    </Typography>
                    <Tooltip title={m.message}>
                      <Typography variant="caption" color="textSecondary" noWrap component="div">
                        {m.message}
                      </Typography>
                    </Tooltip>
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace" }}>{m.to || "—"}</TableCell>
                  <TableCell>
                    <Chip size="small" color={STATUS[m.status].color} variant={m.status === "skipped" ? "outlined" : "filled"} label={STATUS[m.status].label} />
                    <Typography variant="caption" color="textSecondary" component="div">
                      {m.status === "queued" && new Date(m.sendAfter) > new Date()
                        ? `from ${new Date(m.sendAfter).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`
                        : (m.skipReason ?? m.lastError ?? (m.sentAt ? new Date(m.sentAt).toLocaleTimeString([], { timeStyle: "short" }) : ""))}
                      {m.status === "queued" && m.lastError && ` · ${m.lastError}`}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    {m.status === "failed" && (
                      <Button
                        size="small"
                        onClick={() => retry.mutate(m.id, { onError: (err) => notify(errorMessage(err), "error"), onSuccess: () => notify("Will be sent again shortly") })}
                      >
                        Retry
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};
