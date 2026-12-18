import DownloadIcon from "@mui/icons-material/Download";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  LinearProgress,
  Stack,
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
  Typography,
} from "@mui/material";
import { type ReactNode, useState } from "react";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { formatMoney, seesMoney, toMajorText } from "../../../utils/money";

// Amount in major units for spreadsheets, with the currency's own decimals (2 for ETB/USD, 0 for JPY…).
const major = (minor: number, currency: string) => Number(toMajorText(minor, currency));
import { useAuth } from "../../auth/auth-context";
import { METHOD_LABELS, type PaymentMethod } from "../../billing/billing.api";
import {
  downloadCsv,
  presetRange,
  type ReportRange,
  useAttendanceReport,
  useCashierReport,
  useDiagnosesReport,
} from "../reports.api";

type Preset = "today" | "7days" | "month" | "lastMonth";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7days", label: "Last 7 days" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
];
const METHODS: PaymentMethod[] = ["cash", "mobile_money", "card", "bank_transfer", "other"];

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Bold last row with the column totals.
const TotalRow = ({ children }: { children: ReactNode }) => (
  <TableRow sx={{ "& td": { fontWeight: 700, borderTop: 2, borderColor: "divider" } }}>{children}</TableRow>
);

export const ReportsPage = () => {
  const { location, can, user } = useAuth();
  const tabs = [
    can("reports.operational") && { key: "attendance", label: "Attendance" },
    can("reports.clinical") && { key: "diagnoses", label: "Diagnoses (morbidity)" },
    can("reports.financial") && seesMoney(user?.permissions) && { key: "cashier", label: "Cashier" },
  ].filter(Boolean) as { key: string; label: string }[];
  const [tab, setTab] = useState(tabs[0]?.key ?? "");
  const [preset, setPreset] = useState<Preset | null>("month");
  const [range, setRange] = useState<ReportRange>(() => presetRange("month", location?.facility.timeZone ?? "UTC"));

  if (!location) return <Alert severity="info">Choose a location first: reports cover the facility you work at.</Alert>;
  if (tabs.length === 0) return <Alert severity="warning">You do not have permission to view any report.</Alert>;

  const choosePreset = (p: Preset | null) => {
    if (!p) return;
    setPreset(p);
    setRange(presetRange(p, location.facility.timeZone));
  };
  const setDay = (key: keyof ReportRange, value: string) => {
    setPreset(null);
    setRange((r) => ({ ...r, [key]: value }));
  };
  const canExport = can("reports.export");
  const fileName = (name: string) => `${name}_${location.facility.code}_${range.from}_${range.to}.csv`;

  return (
    <>
      <PageHeader title="Reports" subtitle={`${location.facility.name} · days follow the hospital's time zone (${location.facility.timeZone})`} />
      <Card sx={{ mb: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ p: 2, alignItems: { md: "center" } }}>
          <ToggleButtonGroup exclusive size="small" value={preset} onChange={(_e, v) => choosePreset(v)} aria-label="Quick range">
            {PRESETS.map((p) => (
              <ToggleButton key={p.key} value={p.key}>
                {p.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <TextField type="date" label="From" value={range.from} onChange={(e) => setDay("from", e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: 170 }} />
            <TextField
              type="date"
              label="To"
              value={range.to}
              onChange={(e) => setDay("to", e.target.value)}
              error={range.to < range.from}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ width: 170 }}
            />
          </Stack>
        </Stack>
        <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ px: 2 }}>
          {tabs.map((t) => (
            <Tab key={t.key} value={t.key} label={t.label} />
          ))}
        </Tabs>
      </Card>
      {range.to < range.from ? (
        <Alert severity="warning">The end date is before the start date.</Alert>
      ) : tab === "attendance" ? (
        <Attendance range={range} canExport={canExport} fileName={fileName("attendance")} />
      ) : tab === "diagnoses" ? (
        <Diagnoses range={range} canExport={canExport} fileName={fileName("diagnoses")} />
      ) : (
        <Cashier range={range} canExport={canExport} fileName={fileName("cashier")} />
      )}
    </>
  );
};

const ReportCard = ({ title, note, onExport, fetching, children }: { title: string; note?: string; onExport?: () => void; fetching: boolean; children: ReactNode }) => (
  <Card>
    <Stack direction="row" sx={{ p: 2, alignItems: "center", justifyContent: "space-between", gap: 2 }}>
      <Box>
        <Typography variant="subtitle1">{title}</Typography>
        {note && (
          <Typography variant="caption" color="textSecondary">
            {note}
          </Typography>
        )}
      </Box>
      {onExport && (
        <Button size="small" startIcon={<DownloadIcon />} onClick={onExport}>
          Download CSV
        </Button>
      )}
    </Stack>
    {fetching && <LinearProgress />}
    <TableContainer>{children}</TableContainer>
  </Card>
);

const Empty = ({ cols, text }: { cols: number; text: string }) => (
  <TableRow>
    <TableCell colSpan={cols} align="center" sx={{ py: 5 }}>
      <Typography color="textSecondary">{text}</Typography>
    </TableCell>
  </TableRow>
);

const Attendance = ({ range, canExport, fileName }: { range: ReportRange; canExport: boolean; fileName: string }) => {
  const q = useAttendanceReport(range, true);
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  const { days, totals } = q.data;
  // Full names for the CSV; the screen groups them under "Visits", "Patients" and "Triage".
  const cols = ["Day", "Visits", "Outpatient", "Emergency", "Inpatient", "New patients", "Returning patients", "Triage: emergency", "Triage: urgent", "Triage: standard", "Triage: non-urgent", "Not triaged"];
  const groups: [string, string[]][] = [
    ["Visits", ["Total", "Outpatient", "Emergency", "Inpatient"]],
    ["Patients", ["New", "Returning"]],
    ["Triage", ["Emergency", "Urgent", "Standard", "Non-urgent", "None"]],
  ];
  const values = (d: typeof totals) => [d.total, d.outpatient, d.emergency, d.inpatient, d.newPatients, d.returningPatients, d.triage.emergency, d.triage.urgent, d.triage.standard, d.triage.nonUrgent, d.triage.notTriaged];
  return (
    <ReportCard
      title="Patient attendance"
      note="Visits by the day they started; cancelled visits are left out. Visit type is as it is now (admitted patients count as inpatient)."
      fetching={q.isFetching}
      onExport={canExport ? () => downloadCsv(fileName, cols, [...days.map((d) => [d.day, ...values(d)]), ["Total", ...values(totals)]]) : undefined}
    >
      <Table size="small" sx={{ "& th, & td": { px: 1.25 } }}>
        <TableHead>
          <TableRow>
            <TableCell rowSpan={2} sx={{ verticalAlign: "bottom" }}>
              Day
            </TableCell>
            {groups.map(([g, sub]) => (
              <TableCell key={g} colSpan={sub.length} align="center" sx={{ borderLeft: 1, borderColor: "divider" }}>
                {g}
              </TableCell>
            ))}
          </TableRow>
          <TableRow>
            {groups.flatMap(([g, sub]) =>
              sub.map((c, i) => (
                <TableCell key={g + c} align="right" sx={{ whiteSpace: "nowrap", ...(i === 0 && { borderLeft: 1, borderColor: "divider" }) }}>
                  {c}
                </TableCell>
              )),
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {days.length === 0 && <Empty cols={cols.length} text="No visits in this period." />}
          {days.map((d) => (
            <TableRow key={d.day} hover>
              <TableCell sx={{ whiteSpace: "nowrap" }}>{dayLabel(d.day)}</TableCell>
              {values(d).map((v, i) => (
                <TableCell key={i} align="right" sx={{ color: v === 0 ? "text.disabled" : undefined }}>
                  {v}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {days.length > 1 && (
            <TotalRow>
              <TableCell>Total</TableCell>
              {values(totals).map((v, i) => (
                <TableCell key={i} align="right">
                  {v}
                </TableCell>
              ))}
            </TotalRow>
          )}
        </TableBody>
      </Table>
    </ReportCard>
  );
};

const Diagnoses = ({ range, canExport, fileName }: { range: ReportRange; canExport: boolean; fileName: string }) => {
  const q = useDiagnosesReport(range, true);
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  const { rows, totalCases } = q.data;
  const cols = ["ICD-10", "Diagnosis", "Cases", "Confirmed", "Female", "Male", "Other / unknown sex", "Under 5", "5–14", "15+", "Age unknown"];
  const values = (r: (typeof rows)[number]) => [r.total, r.confirmed, r.female, r.male, r.otherSex, r.under5, r.age5to14, r.age15plus, r.ageUnknown];
  return (
    <ReportCard
      title={`Diagnoses · ${totalCases} case${totalCases === 1 ? "" : "s"}`}
      note="Every diagnosis recorded in visits of this period, most frequent first. Age is at the visit; removed diagnoses are left out."
      fetching={q.isFetching}
      onExport={canExport ? () => downloadCsv(fileName, cols, rows.map((r) => [r.code, r.title, ...values(r)])) : undefined}
    >
      <Table size="small">
        <TableHead>
          <TableRow>
            {cols.map((c, i) => (
              <TableCell key={c} align={i > 1 ? "right" : "left"}>
                {c}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && <Empty cols={cols.length} text="No diagnoses recorded in this period." />}
          {rows.map((r) => (
            <TableRow key={`${r.code}|${r.title}`} hover>
              <TableCell sx={{ fontFamily: "monospace" }}>{r.code ?? <Chip size="small" variant="outlined" label="free text" />}</TableCell>
              <TableCell>{r.title}</TableCell>
              {values(r).map((v, i) => (
                <TableCell key={i} align="right" sx={{ fontWeight: i === 0 ? 700 : undefined, color: v === 0 ? "text.disabled" : undefined }}>
                  {v}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ReportCard>
  );
};

const Cashier = ({ range, canExport, fileName }: { range: ReportRange; canExport: boolean; fileName: string }) => {
  const q = useCashierReport(range, true);
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => q.refetch()} />;
  const { days, totals, cashiers } = q.data;
  const money = (minor: number | undefined, currency: string) => (minor ? formatMoney(minor, currency) : "—");
  const cols = ["Day", "Currency", "Receipts", ...METHODS.map((m) => METHOD_LABELS[m]), "Received", "Refunds", "Net"];
  return (
    <Stack spacing={2}>
      <ReportCard
        title="Money received per day"
        note="Payments by the day they were received, per payment method; refunds on the day the money went back. Net = received − refunds."
        fetching={q.isFetching}
        onExport={
          canExport
            ? () =>
                downloadCsv(fileName, cols, [
                  ...days.map((d) => [d.day, d.currency, d.receipts, ...METHODS.map((m) => major(d.byMethod[m] ?? 0, d.currency)), major(d.totalMinor, d.currency), major(d.refundsMinor, d.currency), major(d.netMinor, d.currency)]),
                ])
            : undefined
        }
      >
        <Table size="small">
          <TableHead>
            <TableRow>
              {cols.filter((c) => c !== "Currency").map((c, i) => (
                <TableCell key={c} align={i ? "right" : "left"}>
                  {c}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {days.length === 0 && <Empty cols={cols.length - 1} text="No payments in this period." />}
            {days.map((d) => (
              <TableRow key={`${d.day}|${d.currency}`} hover>
                <TableCell>{dayLabel(d.day)}</TableCell>
                <TableCell align="right">{d.receipts}</TableCell>
                {METHODS.map((m) => (
                  <TableCell key={m} align="right" sx={{ color: d.byMethod[m] ? undefined : "text.disabled" }}>
                    {money(d.byMethod[m], d.currency)}
                  </TableCell>
                ))}
                <TableCell align="right">{formatMoney(d.totalMinor, d.currency)}</TableCell>
                <TableCell align="right" sx={{ color: d.refundsMinor ? "error.main" : "text.disabled" }}>
                  {d.refundsMinor ? `−${formatMoney(d.refundsMinor, d.currency)}` : "—"}
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>
                  {formatMoney(d.netMinor, d.currency)}
                </TableCell>
              </TableRow>
            ))}
            {totals.map((t) => (
              <TotalRow key={t.currency}>
                <TableCell>Total{totals.length > 1 ? ` (${t.currency})` : ""}</TableCell>
                <TableCell align="right">{t.receipts}</TableCell>
                {METHODS.map((m) => (
                  <TableCell key={m} align="right">
                    {money(days.filter((d) => d.currency === t.currency).reduce((s, d) => s + (d.byMethod[m] ?? 0), 0), t.currency)}
                  </TableCell>
                ))}
                <TableCell align="right">{formatMoney(t.totalMinor, t.currency)}</TableCell>
                <TableCell align="right">{t.refundsMinor ? `−${formatMoney(t.refundsMinor, t.currency)}` : "—"}</TableCell>
                <TableCell align="right">{formatMoney(t.netMinor, t.currency)}</TableCell>
              </TotalRow>
            ))}
          </TableBody>
        </Table>
      </ReportCard>

      <ReportCard title="By cashier" fetching={q.isFetching}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Cashier</TableCell>
              <TableCell align="right">Receipts</TableCell>
              <TableCell align="right">Total</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {cashiers.length === 0 && <Empty cols={3} text="No payments in this period." />}
            {cashiers.map((c) => (
              <TableRow key={`${c.userId}|${c.currency}`} hover>
                <TableCell>{c.name}</TableCell>
                <TableCell align="right">{c.receipts}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600 }}>
                  {formatMoney(c.totalMinor, c.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ReportCard>
    </Stack>
  );
};
