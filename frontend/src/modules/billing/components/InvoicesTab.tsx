import PrintIcon from "@mui/icons-material/Print";
import {
  Button,
  Card,
  Chip,
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import { formatMoney } from "../../../utils/money";
import { fullName } from "../../patients/patients.api";
import { fetchInvoice, PAYMENT_MODE_LABELS, type PaymentMode, useInvoices } from "../billing.api";
import { printInvoice } from "../print-receipt";
import { VisitBillDialog } from "./VisitBillDialog";

// Invoices of this facility, newest first: e.g. what insurers and credit customers still owe.
export const InvoicesTab = () => {
  const notify = useNotify();
  const [payer, setPayer] = useState<PaymentMode | "">("");
  const [outstanding, setOutstanding] = useState(false);
  const [openVisit, setOpenVisit] = useState<string | null>(null);
  const invoices = useInvoices({ payer: payer || undefined, outstanding });

  const print = async (id: string) => {
    try {
      if (!printInvoice(await fetchInvoice(id))) notify("Allow pop-ups for this site to print", "warning");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Card>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ p: 2, alignItems: { sm: "center" } }}>
        <TextField select label="Bill to" value={payer} onChange={(e) => setPayer(e.target.value as PaymentMode | "")} sx={{ maxWidth: 220 }}>
          <MenuItem value="">Everyone</MenuItem>
          {Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => (
            <MenuItem key={value} value={value}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <FormControlLabel control={<Switch checked={outstanding} onChange={(e) => setOutstanding(e.target.checked)} />} label="Only with a balance due" />
      </Stack>
      {invoices.isFetching && !invoices.isPending && <LinearProgress />}
      {invoices.isPending ? (
        <Loading />
      ) : invoices.isError ? (
        <LoadError error={invoices.error} onRetry={() => invoices.refetch()} />
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Invoice</TableCell>
                <TableCell>Issued</TableCell>
                <TableCell>Patient</TableCell>
                <TableCell>Bill to</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Balance due</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {invoices.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                    <Typography color="textSecondary">No invoices{outstanding ? " with a balance due" : ""}. Issue one from a patient's bill.</Typography>
                  </TableCell>
                </TableRow>
              )}
              {invoices.data.map((inv) => (
                <TableRow key={inv.id} hover sx={{ opacity: inv.status === "void" ? 0.6 : 1 }}>
                  <TableCell sx={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>
                    {inv.invoiceNumber} {inv.status === "void" && <Chip size="small" variant="outlined" label="Void" />}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{new Date(inv.issuedAt).toLocaleDateString()}</TableCell>
                  <TableCell>
                    {fullName(inv.patient)}
                    <Typography variant="caption" color="textSecondary" component="div">
                      {inv.patient.mrn}
                    </Typography>
                  </TableCell>
                  <TableCell>{PAYMENT_MODE_LABELS[inv.payer]}</TableCell>
                  <TableCell align="right">{formatMoney(inv.totalMinor, inv.currency)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, color: inv.status === "issued" && inv.balanceMinor > 0 ? "warning.main" : "text.disabled" }}>
                    {inv.status === "void" ? "—" : formatMoney(inv.balanceMinor, inv.currency)}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    <Tooltip title="Print">
                      <IconButton size="small" onClick={() => print(inv.id)} aria-label={`Print ${inv.invoiceNumber}`}>
                        <PrintIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Button size="small" onClick={() => setOpenVisit(inv.visitId)}>
                      Open bill
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {openVisit && <VisitBillDialog visitId={openVisit} onClose={() => setOpenVisit(null)} />}
    </Card>
  );
};
