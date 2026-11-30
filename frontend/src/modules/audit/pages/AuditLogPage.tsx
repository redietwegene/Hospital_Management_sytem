import {
  Box,
  Card,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  LinearProgress,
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
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import type { AuditLog } from "../../../types/api";
import { actionLabel, actorName, isWarningAction, useAuditLogs } from "../audit.api";

const formatTime = (iso: string) => new Date(iso).toLocaleString();

// Date inputs give local dates; the API expects instants.
const startOfDay = (date: string) => (date ? new Date(`${date}T00:00:00`).toISOString() : undefined);
const endOfDay = (date: string) => (date ? new Date(`${date}T23:59:59.999`).toISOString() : undefined);

const JsonBlock = ({ label, value }: { label: string; value: unknown }) =>
  value == null ? null : (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {label}
      </Typography>
      <Box
        component="pre"
        sx={{ m: 0, p: 1.5, bgcolor: "action.hover", borderRadius: 1, fontSize: 12, overflow: "auto", maxHeight: 300 }}
      >
        {JSON.stringify(value, null, 2)}
      </Box>
    </Box>
  );

export const AuditLogPage = () => {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<AuditLog | null>(null);

  const logs = useAuditLogs({
    page: page + 1,
    pageSize,
    action: action.trim() || undefined,
    from: startOfDay(from),
    to: endOfDay(to),
  });

  const resetPage = () => setPage(0);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Every sign-in and every change to accounts, roles and records. Entries cannot be edited or deleted." />

      <Card>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ p: 2 }}>
          <TextField
            label="Action starts with"
            placeholder="e.g. auth. or role."
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              resetPage();
            }}
          />
          <TextField
            label="From"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              resetPage();
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="To"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              resetPage();
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>

        {logs.isFetching && !logs.isPending && <LinearProgress />}
        {logs.isPending ? (
          <Loading />
        ) : logs.isError ? (
          <Box sx={{ p: 2 }}>
            <LoadError error={logs.error} onRetry={() => logs.refetch()} />
          </Box>
        ) : (
          <>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Time</TableCell>
                    <TableCell>User</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>Record</TableCell>
                    <TableCell>IP address</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {logs.data.data.map((log) => (
                    <TableRow key={log.id} hover sx={{ cursor: "pointer" }} onClick={() => setOpen(log)}>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>{formatTime(log.occurredAt)}</TableCell>
                      <TableCell>{actorName(log)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={actionLabel(log.action)}
                          color={isWarningAction(log.action) ? "warning" : "default"}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>{log.entityType}</TableCell>
                      <TableCell>{log.ip ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                  {logs.data.data.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 6, color: "text.secondary" }}>
                        No entries match.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={logs.data.meta.total}
              page={page}
              onPageChange={(_e, next) => setPage(next)}
              rowsPerPage={pageSize}
              onRowsPerPageChange={(e) => {
                setPageSize(Number(e.target.value));
                resetPage();
              }}
              rowsPerPageOptions={[25, 50, 100]}
            />
          </>
        )}
      </Card>

      <Dialog open={!!open} onClose={() => setOpen(null)} maxWidth="md" fullWidth>
        {open && (
          <>
            <DialogTitle>{actionLabel(open.action)}</DialogTitle>
            <DialogContent>
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  {formatTime(open.occurredAt)} · {actorName(open)} · {open.ip ?? "unknown IP"}
                  <br />
                  <code>{open.action}</code> on {open.entityType} {open.entityId ?? ""}
                </Typography>
                <JsonBlock label="Before" value={open.before} />
                <JsonBlock label="After" value={open.after} />
                <JsonBlock label="Details" value={open.metadata} />
                <Typography variant="caption" color="text.secondary">
                  Request {open.requestId ?? "—"} · {open.userAgent ?? ""}
                </Typography>
              </Stack>
            </DialogContent>
          </>
        )}
      </Dialog>
    </>
  );
};
