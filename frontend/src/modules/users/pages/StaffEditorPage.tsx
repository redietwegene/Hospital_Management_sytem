import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LockResetIcon from "@mui/icons-material/LockReset";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { ConfirmDialog } from "../../../components/dialogs/ConfirmDialog";
import { errorMessage } from "../../../services/http/errors";
import type { Facility, Location, PermissionModule, Profession, Role, Specialty, StaffUser, UserStatus } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { useFacilities, useLocations, useSpecialties } from "../../settings/settings.api";
import { CredentialsDialog } from "../components/CredentialsDialog";
import { LocationPicker } from "../components/LocationPicker";
import { PermissionMatrix } from "../components/PermissionMatrix";
import { usePermissionCatalog, useRoles } from "../roles.api";
import {
  generateTemporaryPassword,
  PROFESSIONS,
  STATUS_LABELS,
  useResetPassword,
  useSaveStaff,
  useStaffMember,
} from "../users.api";

export const StaffEditorPage = () => {
  const { id } = useParams();
  const member = useStaffMember(id);
  const roles = useRoles();
  const facilities = useFacilities();
  const locations = useLocations(undefined, true);
  const specialties = useSpecialties();
  const catalog = usePermissionCatalog();

  const queries = [roles, facilities, locations, specialties, catalog, ...(id ? [member] : [])];
  const failed = queries.find((q) => q.isError);
  if (failed) return <LoadError error={failed.error} onRetry={() => failed.refetch()} />;
  if (queries.some((q) => q.isPending)) return <Loading />;

  return (
    <StaffForm
      key={id ?? "new"}
      member={member.data}
      roles={roles.data!}
      facilities={facilities.data!}
      locations={locations.data!}
      specialties={specialties.data!}
      modules={catalog.data!}
    />
  );
};

interface StaffFormProps {
  member?: StaffUser;
  roles: Role[];
  facilities: Facility[];
  locations: Location[];
  specialties: Specialty[];
  modules: PermissionModule[];
}

const StaffForm = ({ member, roles, facilities, locations, specialties, modules }: StaffFormProps) => {
  const { user: me, can } = useAuth();
  const navigate = useNavigate();
  const notify = useNotify();
  const save = useSaveStaff();
  const resetPassword = useResetPassword();
  const creating = !member;
  const readOnly = creating ? !can("users.create") : !can("users.update");

  const [givenName, setGivenName] = useState(member?.givenName ?? "");
  const [familyName, setFamilyName] = useState(member?.familyName ?? "");
  const [title, setTitle] = useState(member?.title ?? "");
  const [username, setUsername] = useState(member?.username ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [status, setStatus] = useState<UserStatus>(member?.status ?? "active");
  const [temporaryPassword, setTemporaryPassword] = useState(() => (member ? "" : generateTemporaryPassword()));
  const [roleIds, setRoleIds] = useState<Set<string>>(new Set(member?.roles.map((r) => r.id) ?? []));
  const [locationIds, setLocationIds] = useState<Set<string>>(new Set(member?.locations.map((l) => l.id) ?? []));
  const [allLocations, setAllLocations] = useState(member?.allLocations ?? false);
  const [extraPermissions, setExtraPermissions] = useState<Set<string>>(new Set(member?.extraPermissions ?? []));
  const [profession, setProfession] = useState<Profession | "">(member?.profession ?? "");
  const [specialtyId, setSpecialtyId] = useState(member?.specialty?.id ?? "");
  const [licenseNumber, setLicenseNumber] = useState(member?.licenseNumber ?? "");
  const [qualification, setQualification] = useState(member?.qualification ?? "");
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeLocationIds = new Set(locations.filter((l) => l.isActive).map((l) => l.id));
  const assignedRoleIds = new Set(member?.roles.map((r) => r.id) ?? []);
  // You can hand out a role only if you hold all of its privileges (the server checks this too).
  const canGrant = (role: Role) => assignedRoleIds.has(role.id) || role.permissions.every((p) => me?.permissions.includes(p));

  // Privileges the chosen roles already give; shown locked in the extra-privileges list.
  const fromRoles = new Set(roles.filter((r) => roleIds.has(r.id)).flatMap((r) => r.permissions));
  const effectiveCount = new Set([...fromRoles, ...extraPermissions]).size;
  const extraCount = [...extraPermissions].filter((k) => !fromRoles.has(k)).length;
  const specialtyOptions = specialties.filter((s) => s.isActive || s.id === member?.specialty?.id);

  const toggleRole = (roleId: string) => {
    const next = new Set(roleIds);
    if (next.has(roleId)) next.delete(roleId);
    else next.add(roleId);
    setRoleIds(next);
  };

  const submit = async () => {
    setError(null);
    try {
      const saved = await save.mutateAsync({
        id: member?.id,
        input: {
          ...(creating ? { username: username.trim(), temporaryPassword } : { status }),
          givenName: givenName.trim(),
          familyName: familyName.trim(),
          title: title.trim() || null,
          email: email.trim() || null,
          phone: phone.trim() || null,
          roleIds: [...roleIds],
          // Locations deactivated since they were assigned are dropped.
          locationIds: allLocations ? [] : [...locationIds].filter((id) => activeLocationIds.has(id)),
          allLocations,
          // Extras that a role now covers are dropped to keep the list meaningful.
          extraPermissions: [...extraPermissions].filter((k) => !fromRoles.has(k)),
          profession: profession || null,
          specialtyId: profession && specialtyId ? specialtyId : null,
          licenseNumber: profession ? licenseNumber.trim() || null : null,
          qualification: profession ? qualification.trim() || null : null,
        },
      });
      if (creating) {
        setCredentials({ username: saved.username, password: temporaryPassword });
      } else {
        notify("Staff account saved");
        navigate("/admin/staff");
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const doReset = async () => {
    if (!member) return;
    const password = generateTemporaryPassword();
    try {
      await resetPassword.mutateAsync({ id: member.id, temporaryPassword: password });
      setConfirmReset(false);
      setCredentials({ username: member.username, password });
    } catch (err) {
      setConfirmReset(false);
      notify(errorMessage(err), "error");
    }
  };

  const valid = givenName.trim() && familyName.trim() && (!creating || (username.trim().length >= 3 && temporaryPassword));
  const isSelf = member?.id === me?.id;

  return (
    <>
      <Button component={RouterLink} to="/admin/staff" startIcon={<ArrowBackIcon />} sx={{ mb: 1, ml: -1 }}>
        Staff accounts
      </Button>
      <PageHeader
        title={creating ? "Add staff" : `${member.givenName} ${member.familyName}`}
        subtitle={creating ? undefined : `@${member.username}`}
        actions={
          <>
            {!creating && can("users.reset_password") && !isSelf && (
              <Button startIcon={<LockResetIcon />} onClick={() => setConfirmReset(true)}>
                Reset password
              </Button>
            )}
            {!readOnly && (
              <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!valid}>
                {creating ? "Create account" : "Save changes"}
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2, whiteSpace: "pre-line" }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Card>
            <CardHeader title="Details" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
            <CardContent sx={{ pt: 0 }}>
              <Stack spacing={2}>
                <Stack direction="row" spacing={2}>
                  <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={readOnly} sx={{ maxWidth: 110 }} placeholder="Dr." />
                  <TextField label="Given name" value={givenName} onChange={(e) => setGivenName(e.target.value)} disabled={readOnly} required />
                </Stack>
                <TextField label="Family name" value={familyName} onChange={(e) => setFamilyName(e.target.value)} disabled={readOnly} required />
                <TextField
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ""))}
                  disabled={!creating}
                  required
                  helperText={creating ? "Used to sign in. Letters, numbers, dots, dashes." : "Usernames cannot be changed"}
                />
                <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={readOnly} />
                <TextField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={readOnly} />
                {creating ? (
                  <TextField
                    label="Temporary password"
                    value={temporaryPassword}
                    onChange={(e) => setTemporaryPassword(e.target.value)}
                    helperText="The user must change it at first sign-in"
                    slotProps={{
                      input: {
                        sx: { fontFamily: "monospace" },
                        endAdornment: (
                          <InputAdornment position="end">
                            <Tooltip title="Generate another">
                              <IconButton size="small" onClick={() => setTemporaryPassword(generateTemporaryPassword())}>
                                <AutorenewIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                ) : (
                  <TextField
                    select
                    label="Status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UserStatus)}
                    disabled={readOnly || isSelf}
                    helperText={isSelf ? "You cannot deactivate your own account" : "Inactive and locked users cannot sign in"}
                  >
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <MenuItem key={value} value={value}>
                        {label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              </Stack>
            </CardContent>
          </Card>

          <Card sx={{ mt: 2 }}>
            <CardHeader
              title="Clinician profile"
              subheader="Who this person is. It doesn't change what they can do."
              titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
            />
            <CardContent sx={{ pt: 0 }}>
              <Stack spacing={2}>
                <TextField
                  select
                  label="Profession"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value as Profession | "")}
                  disabled={readOnly}
                >
                  <MenuItem value="">Not a clinician</MenuItem>
                  {PROFESSIONS.map((p) => (
                    <MenuItem key={p.key} value={p.key}>
                      {p.label}
                    </MenuItem>
                  ))}
                </TextField>
                {profession && (
                  <>
                    <TextField
                      select
                      label="Specialty"
                      value={specialtyId}
                      onChange={(e) => setSpecialtyId(e.target.value)}
                      disabled={readOnly}
                    >
                      <MenuItem value="">None / general</MenuItem>
                      {specialtyOptions.map((s) => (
                        <MenuItem key={s.id} value={s.id}>
                          {s.name}
                          {!s.isActive && " (inactive)"}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      label="License / registration number"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      disabled={readOnly}
                      helperText="Printed on prescriptions and certificates"
                    />
                    <TextField
                      label="Qualification"
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value)}
                      disabled={readOnly}
                      placeholder="e.g. MD, BSc Nursing"
                    />
                  </>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={2}>
            <Card>
              <CardHeader
                title="Roles"
                subheader="What this person can do"
                titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
              />
              <CardContent sx={{ pt: 0 }}>
                {roles.length === 0 && <Alert severity="info">No roles yet. Create roles under Roles & privileges.</Alert>}
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 0.5 }}>
                  {roles.map((role) => {
                    const grantable = canGrant(role);
                    return (
                      <Tooltip key={role.id} title={grantable ? "" : "You can only grant roles whose privileges you have"}>
                        <FormControlLabel
                          disabled={readOnly || !grantable}
                          sx={{ alignItems: "flex-start", m: 0 }}
                          control={
                            <Checkbox size="small" checked={roleIds.has(role.id)} onChange={() => toggleRole(role.id)} sx={{ mt: -0.5 }} />
                          }
                          label={
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {role.name}
                              </Typography>
                              {role.description && (
                                <Typography variant="caption" color="text.secondary">
                                  {role.description}
                                </Typography>
                              )}
                            </Box>
                          }
                        />
                      </Tooltip>
                    );
                  })}
                </Box>
              </CardContent>
            </Card>

            <Card>
              <CardHeader
                title="Locations"
                subheader="Where this person can sign in"
                titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }}
              />
              <CardContent sx={{ pt: 0 }}>
                <LocationPicker
                  facilities={facilities}
                  locations={locations}
                  selected={locationIds}
                  onChange={setLocationIds}
                  allLocations={allLocations}
                  onAllLocationsChange={setAllLocations}
                  disabled={readOnly}
                />
              </CardContent>
            </Card>

            <Accordion variant="outlined" disableGutters defaultExpanded={extraCount > 0}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>
                    Extra privileges {extraCount > 0 && `(${extraCount})`}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Only for this person, on top of their roles. Can do {effectiveCount} things in total.
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Alert severity="info" sx={{ mb: 2 }}>
                  Use this for one-off exceptions. If several people need the same privileges, create a role instead.
                  To give someone <em>fewer</em> privileges than a role, create a smaller role.
                </Alert>
                <PermissionMatrix
                  modules={modules}
                  selected={extraPermissions}
                  onChange={setExtraPermissions}
                  inherited={fromRoles}
                  readOnly={readOnly}
                  isGrantable={(key) => !!me?.permissions.includes(key)}
                />
              </AccordionDetails>
            </Accordion>
          </Stack>
        </Grid>
      </Grid>

      <ConfirmDialog
        open={confirmReset}
        title="Reset password?"
        message={`${member?.givenName} will be signed out everywhere and must choose a new password using the temporary one you'll see next.`}
        confirmLabel="Reset password"
        loading={resetPassword.isPending}
        onConfirm={doReset}
        onClose={() => setConfirmReset(false)}
      />
      {credentials && (
        <CredentialsDialog
          username={credentials.username}
          password={credentials.password}
          onClose={() => {
            setCredentials(null);
            if (creating) {
              notify("Staff account created");
              navigate("/admin/staff");
            }
          }}
        />
      )}
    </>
  );
};
