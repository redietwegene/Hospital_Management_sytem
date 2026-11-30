import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditIcon from "@mui/icons-material/Edit";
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
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney, seesMoney, toMajorText, toMinor } from "../../../utils/money";
import { useAuth } from "../../auth/auth-context";
import { rangeLabel, useSaveTest, useTestCatalog, type OrderableTest, type OrderCategory, type TestParameter } from "../clinical.api";
import { OrderPaymentCard } from "../components/OrderPaymentCard";

const CATALOG_PERMISSION: Record<OrderCategory, string> = {
  laboratory: "lab.catalog.manage",
  imaging: "radiology.catalog.manage",
};

export const TestCatalogPage = () => {
  const { can, user } = useAuth();
  const money = seesMoney(user?.permissions);
  const catalog = useTestCatalog(true);
  const [tab, setTab] = useState<OrderCategory>("laboratory");
  const [editing, setEditing] = useState<OrderableTest | "new" | null>(null);
  const canEdit = (c: OrderCategory) => can(CATALOG_PERMISSION[c]) || can("billing.price_lists.manage");

  return (
    <>
      <PageHeader
        title="Tests & imaging"
        subtitle="What doctors can order, each with its own price. Lab tests list their result fields with units and normal ranges."
        actions={
          canEdit(tab) && (
            <Button startIcon={<AddIcon />} variant="contained" onClick={() => setEditing("new")}>
              Add {tab === "laboratory" ? "lab test" : "imaging study"}
            </Button>
          )
        }
      />
      {money && <OrderPaymentCard />}
      <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="laboratory" label="Laboratory" />
        <Tab value="imaging" label="X-ray / Ultrasound / Imaging" />
      </Tabs>
      {catalog.isPending ? (
        <Loading />
      ) : catalog.isError ? (
        <LoadError error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : (
        <Card>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Code</TableCell>
                <TableCell>Name</TableCell>
                <TableCell>{tab === "laboratory" ? "Sample" : "Modality"}</TableCell>
                {tab === "laboratory" && <TableCell>Result fields</TableCell>}
                {money && <TableCell align="right">Price</TableCell>}
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {catalog.data.tests
                .filter((t) => t.category === tab)
                .map((t) => (
                  <TableRow key={t.id} sx={{ opacity: t.isActive ? 1 : 0.5 }}>
                    <TableCell>{t.code}</TableCell>
                    <TableCell>
                      {t.name} {!t.isActive && <Chip size="small" label="Not offered" />}
                    </TableCell>
                    <TableCell>{(tab === "laboratory" ? t.specimen : t.modality) ?? "—"}</TableCell>
                    {tab === "laboratory" && (
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          {t.parameters.map((p) => p.name).join(", ") || "Free text"}
                        </Typography>
                      </TableCell>
                    )}
                    {money && <TableCell align="right">{formatMoney(t.billableService?.priceMinor ?? 0, catalog.data.currency)}</TableCell>}
                    <TableCell align="right">
                      {canEdit(t.category) && (
                        <IconButton onClick={() => setEditing(t)} aria-label="Edit">
                          <EditIcon />
                        </IconButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {editing && catalog.data && (
        <TestDialog
          test={editing === "new" ? null : editing}
          category={editing === "new" ? tab : editing.category}
          currency={catalog.data.currency}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
};

// Parameter rows edited as text; numbers and lists are converted on save.
interface ParamRow {
  code: string;
  name: string;
  kind: TestParameter["kind"];
  unit: string;
  low: string;
  high: string;
  options: string;
  abnormal: string;
}

const toRow = (p: TestParameter): ParamRow => ({
  code: p.code,
  name: p.name,
  kind: p.kind,
  unit: p.unit ?? "",
  low: p.low != null ? String(p.low) : "",
  high: p.high != null ? String(p.high) : "",
  options: p.options?.join(", ") ?? "",
  abnormal: p.abnormal?.join(", ") ?? "",
});

const list = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const toParameter = (r: ParamRow): TestParameter => ({
  code: r.code.trim().toUpperCase(),
  name: r.name.trim(),
  kind: r.kind,
  unit: r.kind === "number" ? r.unit.trim() || null : null,
  low: r.kind === "number" && r.low.trim() !== "" ? Number(r.low) : null,
  high: r.kind === "number" && r.high.trim() !== "" ? Number(r.high) : null,
  ...(r.kind === "choice" ? { options: list(r.options), abnormal: list(r.abnormal) } : {}),
});

const TestDialog = ({
  test,
  category,
  currency,
  onClose,
}: {
  test: OrderableTest | null;
  category: OrderCategory;
  currency: string;
  onClose: () => void;
}) => {
  const notify = useNotify();
  const { can } = useAuth();
  // Only billing staff set prices; others add tests and billing prices them later.
  const setsPrice = can("billing.price_lists.manage");
  const save = useSaveTest();
  const [code, setCode] = useState(test?.code ?? "");
  const [name, setName] = useState(test?.name ?? "");
  const [detail, setDetail] = useState((category === "laboratory" ? test?.specimen : test?.modality) ?? "");
  const [price, setPrice] = useState(test ? toMajorText(test.billableService?.priceMinor ?? 0, currency) : "");
  const [active, setActive] = useState(test?.isActive ?? true);
  const [rows, setRows] = useState<ParamRow[]>(() => (test?.parameters ?? []).map(toRow));
  const [error, setError] = useState<string | null>(null);
  const isLab = category === "laboratory";

  const setRow = (index: number, patch: Partial<ParamRow>) => setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const submit = async () => {
    setError(null);
    const priceMinor = setsPrice ? toMinor(price, currency) : undefined;
    if (priceMinor === null) return setError("Enter a valid price (0 if free)");
    if (rows.some((r) => !r.code.trim() || !r.name.trim())) return setError("Every result field needs a code and a name");
    if (rows.some((r) => (r.low && Number.isNaN(Number(r.low))) || (r.high && Number.isNaN(Number(r.high))))) {
      return setError("Normal ranges must be numbers");
    }
    const parameters = isLab ? rows.map(toParameter) : undefined;
    const details = isLab ? { specimen: detail.trim() || null } : { modality: detail.trim() || null };
    try {
      await save.mutateAsync(
        test
          ? {
              id: test.id,
              input: {
                name: name.trim(),
                ...details,
                parameters,
                priceMinor,
                isActive: active,
              },
            }
          : {
              input: {
                code: code.trim(),
                name: name.trim(),
                category,
                ...details,
                parameters,
                priceMinor,
              },
            },
      );
      notify(test ? "Test updated" : "Test added");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>{test ? `Edit ${test.name}` : isLab ? "New lab test" : "New imaging study"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 3 }}>
              <TextField label="Code" value={code} onChange={(e) => setCode(e.target.value)} disabled={!!test} required fullWidth />
            </Grid>
            <Grid size={{ xs: 12, sm: 9 }}>
              <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required fullWidth />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label={isLab ? "Sample" : "Modality"}
                placeholder={isLab ? "Blood, urine, stool…" : "X-ray, ultrasound, CT…"}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                fullWidth
              />
            </Grid>
            {setsPrice && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Price"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                  fullWidth
                  slotProps={{
                    input: {
                      endAdornment: <InputAdornment position="end">{currency}</InputAdornment>,
                    },
                    htmlInput: { inputMode: "decimal" },
                  }}
                />
              </Grid>
            )}
          </Grid>
          {!setsPrice && !test && <Alert severity="info">Billing staff will set the price. Until then the test is free.</Alert>}
          {test && (
            <FormControlLabel
              control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />}
              label="Offered (doctors can order it)"
            />
          )}

          {isLab && (
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Result fields
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Numbers are flagged low / high outside the normal range. For choices, list the answers and which of them are abnormal. Leave
                empty for a single free-text result.
              </Typography>
              <Stack spacing={1.5}>
                {rows.map((r, i) => (
                  <Grid container spacing={1} key={i} sx={{ alignItems: "center" }}>
                    <Grid size={{ xs: 4, sm: 1.5 }}>
                      <TextField size="small" label="Code" value={r.code} onChange={(e) => setRow(i, { code: e.target.value })} fullWidth />
                    </Grid>
                    <Grid size={{ xs: 8, sm: 3 }}>
                      <TextField size="small" label="Name" value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} fullWidth />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <TextField
                        size="small"
                        select
                        label="Type"
                        value={r.kind}
                        onChange={(e) =>
                          setRow(i, {
                            kind: e.target.value as ParamRow["kind"],
                          })
                        }
                        fullWidth
                      >
                        <MenuItem value="number">Number</MenuItem>
                        <MenuItem value="choice">Choice</MenuItem>
                        <MenuItem value="text">Text</MenuItem>
                      </TextField>
                    </Grid>
                    {r.kind === "number" && (
                      <>
                        <Grid size={{ xs: 6, sm: 1.5 }}>
                          <TextField
                            size="small"
                            label="Unit"
                            value={r.unit}
                            onChange={(e) => setRow(i, { unit: e.target.value })}
                            fullWidth
                          />
                        </Grid>
                        <Grid size={{ xs: 5, sm: 1.5 }}>
                          <TextField
                            size="small"
                            label="Low"
                            value={r.low}
                            onChange={(e) => setRow(i, { low: e.target.value })}
                            fullWidth
                          />
                        </Grid>
                        <Grid size={{ xs: 5, sm: 1.5 }}>
                          <TextField
                            size="small"
                            label="High"
                            value={r.high}
                            onChange={(e) => setRow(i, { high: e.target.value })}
                            fullWidth
                          />
                        </Grid>
                      </>
                    )}
                    {r.kind === "choice" && (
                      <>
                        <Grid size={{ xs: 12, sm: 2.5 }}>
                          <TextField
                            size="small"
                            label="Answers"
                            placeholder="Negative, Positive"
                            value={r.options}
                            onChange={(e) => setRow(i, { options: e.target.value })}
                            fullWidth
                          />
                        </Grid>
                        <Grid size={{ xs: 10, sm: 2 }}>
                          <TextField
                            size="small"
                            label="Abnormal"
                            placeholder="Positive"
                            value={r.abnormal}
                            onChange={(e) => setRow(i, { abnormal: e.target.value })}
                            fullWidth
                          />
                        </Grid>
                      </>
                    )}
                    {r.kind === "text" && <Grid size={{ xs: 10, sm: 4.5 }} />}
                    <Grid size={{ xs: 2, sm: 1 }}>
                      <IconButton onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove field">
                        <DeleteOutlinedIcon />
                      </IconButton>
                    </Grid>
                  </Grid>
                ))}
              </Stack>
              <Button
                startIcon={<AddIcon />}
                sx={{ mt: 1 }}
                onClick={() =>
                  setRows((rs) => [
                    ...rs,
                    {
                      code: "",
                      name: "",
                      kind: "number",
                      unit: "",
                      low: "",
                      high: "",
                      options: "",
                      abnormal: "",
                    },
                  ])
                }
              >
                Add result field
              </Button>
              {rows.some((r) => r.kind === "number" && (r.low || r.high)) && (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                  Ranges:{" "}
                  {rows
                    .filter((r) => r.kind === "number")
                    .map((r) => `${r.name || r.code} ${rangeLabel(toParameter(r))}`)
                    .join(" · ")}
                </Typography>
              )}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!name.trim() || (!test && !code.trim())}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};
