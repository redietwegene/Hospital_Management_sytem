import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Navigate, useParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { ageLabel, fullName, sexLabel } from "../../patients/patients.api";
import {
  flagFor,
  ITEM_STATUS,
  rangeLabel,
  useItemActions,
  useWorklist,
  type OrderCategory,
  type ResultFlag,
  type WorklistItem,
} from "../clinical.api";
import { ResultsView } from "../components/ResultsView";

const PERMS: Record<OrderCategory, { collect: string; result: string; verify: string }> = {
  laboratory: {
    collect: "lab.samples.collect",
    result: "lab.results.enter",
    verify: "lab.results.verify",
  },
  imaging: {
    collect: "radiology.studies.perform",
    result: "radiology.reports.write",
    verify: "radiology.reports.verify",
  },
};

const TITLES: Record<OrderCategory, { title: string; collect: string; collectDone: string; results: string }> = {
  laboratory: {
    title: "Laboratory",
    collect: "Sample taken",
    collectDone: "Sample taken",
    results: "Enter results",
  },
  imaging: {
    title: "Radiology",
    collect: "Study done",
    collectDone: "Study done",
    results: "Write report",
  },
};

const FLAG_TEXT: Record<ResultFlag, string> = {
  low: "Low",
  high: "High",
  abnormal: "Abnormal",
};

// Tests grouped by patient visit, keeping the worklist's order (most urgent first).
const groupByVisit = (items: WorklistItem[]) => {
  const groups = new Map<string, WorklistItem[]>();
  for (const i of items) groups.set(i.visitId, [...(groups.get(i.visitId) ?? []), i]);
  return [...groups.values()];
};

export const WorklistPage = () => {
  const { category } = useParams();
  if (category !== "laboratory" && category !== "imaging") return <Navigate to="/" replace />;
  return <Worklist key={category} category={category} />;
};

const Worklist = ({ category }: { category: OrderCategory }) => {
  const { location, can } = useAuth();
  const notify = useNotify();
  const [view, setView] = useState<"active" | "done">("active");
  const list = useWorklist(location?.id, category, view);
  const actions = useItemActions();
  const [entering, setEntering] = useState<WorklistItem | null>(null);
  const [cancelling, setCancelling] = useState<WorklistItem | null>(null);
  const [reason, setReason] = useState("");
  const perms = PERMS[category];
  const text = TITLES[category];

  if (!location) return <Alert severity="info">Choose your location to see its worklist.</Alert>;

  const run = async (action: () => Promise<unknown>, done?: string) => {
    try {
      await action();
      if (done) notify(done);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const groups = groupByVisit(list.data ?? []);

  return (
    <>
      <PageHeader
        title={`${text.title} — ${location.name}`}
        subtitle="Emergency and urgent first, then oldest. Results go to the doctor once verified. Updates automatically."
      />
      <Tabs value={view} onChange={(_e, v) => setView(v)} sx={{ mb: 2 }}>
        <Tab value="active" label="To do" />
        <Tab value="done" label="Done (last 24 h)" />
      </Tabs>

      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <LoadError error={list.error} onRetry={() => list.refetch()} />
      ) : groups.length === 0 ? (
        <Card>
          <Typography color="text.secondary" sx={{ p: 6, textAlign: "center" }}>
            {view === "active" ? "Nothing to do." : "Nothing finished in the last day."}
          </Typography>
        </Card>
      ) : (
        <Stack spacing={2}>
          {list.isFetching && <LinearProgress />}
          {groups.map((items) => {
            const first = items[0];
            const p = first.patient;
            const emergency = first.visit?.type === "emergency";
            const urgent = items.some((i) => i.order.priority === "urgent");
            return (
              <Card
                key={first.visitId}
                sx={{
                  borderLeft: 6,
                  borderLeftColor: emergency ? "error.main" : urgent ? "warning.main" : "divider",
                }}
              >
                <Box sx={{ p: 2, pb: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ fontWeight: 700 }}>{p ? fullName(p) : "Unknown patient"}</Typography>
                    {emergency && <Chip size="small" color="error" label="Emergency" />}
                    {urgent && <Chip size="small" color="warning" label="Urgent" />}
                  </Stack>
                  {p && (
                    <Typography variant="body2" color="text.secondary">
                      {p.mrn} · {ageLabel(p)} · {sexLabel(p.sex)}
                    </Typography>
                  )}
                  {[...new Set(items.map((i) => i.order.clinicalNote).filter(Boolean))].map((n) => (
                    <Typography key={n} variant="body2" sx={{ mt: 0.5 }}>
                      Clinical info: {n}
                    </Typography>
                  ))}
                </Box>
                {items.map((i) => (
                  <Box
                    key={i.id}
                    sx={{
                      px: 2,
                      py: 1.5,
                      borderTop: 1,
                      borderColor: "divider",
                    }}
                  >
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
                      <Box sx={{ flexGrow: 1 }}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Typography sx={{ fontWeight: 600 }}>{i.test.name}</Typography>
                          {(i.test.specimen || i.test.modality) && (
                            <Typography variant="body2" color="text.secondary">
                              {i.test.specimen ?? i.test.modality}
                            </Typography>
                          )}
                          {i.awaitingPayment ? (
                            <Chip size="small" color="warning" label="Waiting for payment" />
                          ) : (
                            <Chip
                              size="small"
                              color={ITEM_STATUS[i.status].color}
                              label={i.status === "collected" ? text.collectDone : ITEM_STATUS[i.status].label}
                            />
                          )}
                        </Stack>
                        {i.status === "cancelled" && i.cancelReason && (
                          <Typography variant="caption" color="text.secondary">
                            Cancelled: {i.cancelReason}
                          </Typography>
                        )}
                      </Box>
                      {view === "active" && (
                        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                          {i.status === "ordered" && can(perms.collect) && (
                            <Button
                              variant="outlined"
                              size="small"
                              disabled={i.awaitingPayment || actions.collect.isPending}
                              onClick={() =>
                                run(() => actions.collect.mutateAsync(i.id), `${i.test.name}: ${text.collectDone.toLowerCase()}`)
                              }
                            >
                              {text.collect}
                            </Button>
                          )}
                          {i.status !== "resulted" && can(perms.result) && (
                            <Button variant="contained" size="small" disabled={i.awaitingPayment} onClick={() => setEntering(i)}>
                              {text.results}
                            </Button>
                          )}
                          {i.status === "resulted" && (
                            <>
                              {can(perms.result) && (
                                <Button size="small" onClick={() => setEntering(i)}>
                                  Correct
                                </Button>
                              )}
                              {can(perms.verify) && (
                                <Button
                                  variant="contained"
                                  color="success"
                                  size="small"
                                  disabled={actions.verify.isPending}
                                  onClick={() => run(() => actions.verify.mutateAsync(i.id), `${i.test.name} released to the doctor`)}
                                >
                                  Verify & release
                                </Button>
                              )}
                            </>
                          )}
                          {(i.status === "ordered" || i.status === "collected") && can(perms.verify) && (
                            <Button
                              size="small"
                              color="error"
                              onClick={() => {
                                setReason("");
                                setCancelling(i);
                              }}
                            >
                              Cancel
                            </Button>
                          )}
                        </Stack>
                      )}
                    </Stack>
                    {(i.status === "resulted" || i.status === "verified") && (
                      <ResultsView
                        parameters={i.test.parameters}
                        results={i.results}
                        flags={i.flags}
                        comment={i.resultComment}
                        findings={i.findings}
                        impression={i.impression}
                      />
                    )}
                  </Box>
                ))}
              </Card>
            );
          })}
        </Stack>
      )}

      {entering && <ResultDialog item={entering} canVerify={can(perms.verify)} onClose={() => setEntering(null)} title={text.results} />}

      <Dialog open={!!cancelling} onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Cancel {cancelling?.test.name}?</DialogTitle>
        <DialogContent>
          <TextField
            label="Reason"
            placeholder="e.g. Sample rejected, reagent out of stock"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            sx={{ mt: 1 }}
            autoFocus
            fullWidth
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelling(null)}>Keep</Button>
          <Button
            color="error"
            variant="contained"
            disabled={!reason.trim()}
            loading={actions.cancel.isPending}
            onClick={() =>
              cancelling &&
              run(async () => {
                await actions.cancel.mutateAsync({
                  id: cancelling.id,
                  reason: reason.trim(),
                });
                setCancelling(null);
              }, "Test cancelled")
            }
          >
            Cancel test
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

// Lab: one field per result (numbers flagged against the reference range as you type). Imaging: report.
const ResultDialog = ({
  item,
  canVerify,
  onClose,
  title,
}: {
  item: WorklistItem;
  canVerify: boolean;
  onClose: () => void;
  title: string;
}) => {
  const { results: save } = useItemActions();
  const parameters = item.test.parameters;
  const isLab = item.category === "laboratory";
  // Tests without defined fields get one free-text result.
  const fields = parameters.length > 0 ? parameters : [{ code: "RESULT", name: "Result", kind: "text" as const }];
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(item.results ?? {}),
  }));
  const [comment, setComment] = useState(item.resultComment ?? "");
  const [findings, setFindings] = useState(item.findings ?? "");
  const [impression, setImpression] = useState(item.impression ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = async (verify: boolean) => {
    setError(null);
    try {
      await save.mutateAsync({
        id: item.id,
        input: isLab
          ? { results: values, comment: comment.trim() || null, verify }
          : {
              findings: findings.trim() || null,
              impression: impression.trim() || null,
              verify,
            },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {title}: {item.test.name}
        <Typography variant="body2" color="text.secondary">
          {item.patient ? `${fullName(item.patient)} · ${item.patient.mrn}` : ""}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {isLab ? (
            <>
              {fields.map((p) => {
                const flag = flagFor(p, values[p.code]);
                const range = rangeLabel(p);
                const helper = [range && `Normal ${range}`, flag && FLAG_TEXT[flag]].filter(Boolean).join(" · ");
                return p.kind === "choice" ? (
                  <TextField
                    key={p.code}
                    select
                    label={p.name}
                    value={values[p.code] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [p.code]: e.target.value }))}
                    error={!!flag}
                    helperText={flag ? "Abnormal" : " "}
                  >
                    <MenuItem value="">—</MenuItem>
                    {p.options?.map((o) => (
                      <MenuItem key={o} value={o}>
                        {o}
                      </MenuItem>
                    ))}
                  </TextField>
                ) : (
                  <TextField
                    key={p.code}
                    label={p.name}
                    value={values[p.code] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [p.code]: e.target.value }))}
                    error={!!flag}
                    helperText={helper || " "}
                    slotProps={{
                      htmlInput: p.kind === "number" ? { inputMode: "decimal" } : undefined,
                      input: p.unit
                        ? {
                            endAdornment: <InputAdornment position="end">{p.unit}</InputAdornment>,
                          }
                        : undefined,
                    }}
                  />
                );
              })}
              <TextField label="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} multiline minRows={2} />
            </>
          ) : (
            <>
              <TextField label="Findings" value={findings} onChange={(e) => setFindings(e.target.value)} multiline minRows={5} autoFocus />
              <TextField
                label="Impression / conclusion"
                value={impression}
                onChange={(e) => setImpression(e.target.value)}
                multiline
                minRows={2}
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button onClick={() => submit(false)} loading={save.isPending} variant={canVerify ? "outlined" : "contained"}>
          Save {canVerify ? "(verify later)" : "for verification"}
        </Button>
        {canVerify && (
          <Button variant="contained" color="success" onClick={() => submit(true)} loading={save.isPending}>
            Save & release
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
