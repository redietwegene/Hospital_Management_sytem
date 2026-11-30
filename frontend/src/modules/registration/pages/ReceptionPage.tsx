import PersonAddIcon from "@mui/icons-material/PersonAdd";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  InputAdornment,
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
import { useNavigate } from "react-router";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { useDebounced } from "../../../hooks/useDebounced";
import type { PatientSummary } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { PatientFormDialog } from "../../patients/components/PatientFormDialog";
import { ageLabel, fullName, sexLabel, usePatientSearch } from "../../patients/patients.api";
import { CheckInDialog } from "../components/CheckInDialog";
import { EmergencyAdmitDialog } from "../components/EmergencyAdmitDialog";
import { receivesEmergencies } from "../registration.api";

export const ReceptionPage = () => {
  const { can, location } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [registering, setRegistering] = useState(false);
  const [checkingIn, setCheckingIn] = useState<PatientSummary | null>(null);
  const [admitting, setAdmitting] = useState(false);
  const q = useDebounced(search.trim());
  const results = usePatientSearch(q, page + 1);

  const canCheckIn = can("registration.check_in") && !!location;

  return (
    <>
      <PageHeader
        title="Reception"
        subtitle="Search first to avoid duplicate records. Register only if the patient isn't found."
        actions={
          <>
            {can("emergency.register") && receivesEmergencies(location?.services) && (
              <Button variant="outlined" color="error" onClick={() => setAdmitting(true)}>
                Emergency
              </Button>
            )}
            {can("patients.create") && (
              <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setRegistering(true)}>
                Register new patient
              </Button>
            )}
          </>
        }
      />

      {can("registration.check_in") && !location && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Choose your location to check patients in.
        </Alert>
      )}

      <Card>
        <Box sx={{ p: 2 }}>
          <TextField
            placeholder="Search by name, phone, MRN or ID number"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            autoFocus
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
                sx: { fontSize: 18 },
              },
            }}
            size="medium"
          />
        </Box>
        {results.isFetching && !results.isPending && <LinearProgress />}
        {results.isPending ? (
          <Loading />
        ) : results.isError ? (
          <Box sx={{ p: 2 }}>
            <LoadError error={results.error} onRetry={() => results.refetch()} />
          </Box>
        ) : (
          <>
            {!q && (
              <Typography variant="overline" color="text.secondary" sx={{ px: 2 }}>
                Recently registered or updated
              </Typography>
            )}
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Patient</TableCell>
                    <TableCell>MRN</TableCell>
                    <TableCell>Age / sex</TableCell>
                    <TableCell>Phone</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {results.data.data.map((p) => (
                    <TableRow key={p.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/patients/${p.id}`)}>
                      <TableCell sx={{ fontWeight: 600 }}>
                        {fullName(p)}
                        {p.isUnknown && <Chip size="small" color="warning" variant="outlined" label="Details to complete" sx={{ ml: 1 }} />}
                      </TableCell>
                      <TableCell sx={{ fontFamily: "monospace" }}>{p.mrn}</TableCell>
                      <TableCell>
                        {ageLabel(p)} · {sexLabel(p.sex)}
                      </TableCell>
                      <TableCell>{p.phone}</TableCell>
                      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                        {canCheckIn && (
                          <Button size="small" variant="outlined" onClick={() => setCheckingIn(p)}>
                            Check in
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {results.data.data.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                        <Stack spacing={1.5} sx={{ alignItems: "center" }}>
                          <Typography color="text.secondary">
                            {q ? `No patient found for “${q}”.` : "No patients registered yet."}
                          </Typography>
                          {can("patients.create") && (
                            <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setRegistering(true)}>
                              Register new patient
                            </Button>
                          )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={results.data.meta.total}
              page={page}
              onPageChange={(_e, next) => setPage(next)}
              rowsPerPage={20}
              rowsPerPageOptions={[20]}
            />
          </>
        )}
      </Card>

      {registering && (
        <PatientFormDialog
          initialSearch={search}
          onClose={() => setRegistering(false)}
          onSaved={(patient) => {
            setRegistering(false);
            if (canCheckIn) setCheckingIn(patient);
            else navigate(`/patients/${patient.id}`);
          }}
          onUseExisting={(patient) => {
            setRegistering(false);
            if (canCheckIn) setCheckingIn(patient);
            else navigate(`/patients/${patient.id}`);
          }}
        />
      )}
      {checkingIn && <CheckInDialog patient={checkingIn} onClose={() => setCheckingIn(null)} />}
      {admitting && <EmergencyAdmitDialog onClose={() => setAdmitting(false)} />}
    </>
  );
};
