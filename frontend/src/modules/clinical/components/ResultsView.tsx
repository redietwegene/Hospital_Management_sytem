import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { FLAG_LABELS, rangeLabel, type ResultFlag, type TestParameter } from "../clinical.api";

interface Props {
  parameters: TestParameter[];
  results: Record<string, string> | null;
  flags: Record<string, ResultFlag> | null;
  comment?: string | null;
  findings?: string | null;
  impression?: string | null;
}

// Lab values with units, reference ranges and low / high / abnormal flags; or an imaging report.
export const ResultsView = ({ parameters, results, flags, comment, findings, impression }: Props) => {
  if (findings || impression) {
    return (
      <Box sx={{ mt: 1 }}>
        {findings && (
          <>
            <Typography variant="caption" color="text.secondary">
              Findings
            </Typography>
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mb: 1 }}>
              {findings}
            </Typography>
          </>
        )}
        {impression && (
          <>
            <Typography variant="caption" color="text.secondary">
              Impression
            </Typography>
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", fontWeight: 600 }}>
              {impression}
            </Typography>
          </>
        )}
      </Box>
    );
  }
  if (!results) return null;
  // Tests without defined fields store free values; show whatever was entered.
  const rows: TestParameter[] =
    parameters.length > 0
      ? parameters.filter((p) => results[p.code])
      : Object.keys(results).map((code) => ({
          code,
          name: code,
          kind: "text",
        }));
  return (
    <Box sx={{ mt: 1 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Test</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Unit</TableCell>
            <TableCell>Reference</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((p) => {
            const flag = flags?.[p.code];
            return (
              <TableRow key={p.code}>
                <TableCell>{p.name}</TableCell>
                <TableCell
                  sx={{
                    fontWeight: flag ? 700 : undefined,
                    color: flag ? "error.main" : undefined,
                  }}
                >
                  {results[p.code]}
                  {flag && ` ${FLAG_LABELS[flag]}`}
                </TableCell>
                <TableCell>{p.unit ?? ""}</TableCell>
                <TableCell>{p.kind === "choice" ? "" : rangeLabel(p)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {comment && (
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>
          Comment: {comment}
        </Typography>
      )}
    </Box>
  );
};
