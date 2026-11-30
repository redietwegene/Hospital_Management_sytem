import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { errorMessage } from "../../../services/http/errors";
import type { PermissionModule, Role, RoleTemplate } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { PermissionMatrix } from "../components/PermissionMatrix";
import { usePermissionCatalog, useRole, useRoleTemplates, useSaveRole } from "../roles.api";

// /admin/roles/new            — blank or from a template
// /admin/roles/new?from=<id>  — copy of an existing role
// /admin/roles/:id            — edit (read-only for built-in roles or without roles.manage)
export const RoleEditorPage = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const copyFromId = id ? undefined : (searchParams.get("from") ?? undefined);

  const catalog = usePermissionCatalog();
  const templates = useRoleTemplates();
  const role = useRole(id);
  const source = useRole(copyFromId);

  const queries = [catalog, templates, ...(id ? [role] : []), ...(copyFromId ? [source] : [])];
  const failed = queries.find((q) => q.isError);
  if (failed) return <LoadError error={failed.error} onRetry={() => failed.refetch()} />;
  if (queries.some((q) => q.isPending)) return <Loading />;

  const initial: Role | undefined = id
    ? role.data
    : source.data && { ...source.data, id: "", name: `${source.data.name} (copy)`, isSystem: false, userCount: 0 };

  return (
    <RoleForm
      key={id ?? copyFromId ?? "new"}
      roleId={id}
      initial={initial}
      modules={catalog.data!}
      templates={templates.data!}
      initialTemplateKey={searchParams.get("template")}
    />
  );
};

interface RoleFormProps {
  roleId?: string;
  initial?: Role;
  modules: PermissionModule[];
  templates: RoleTemplate[];
  initialTemplateKey: string | null;
}

const RoleForm = ({ roleId, initial, modules, templates, initialTemplateKey }: RoleFormProps) => {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const notify = useNotify();
  const saveRole = useSaveRole();

  const allKeys = useMemo(() => new Set(modules.flatMap((m) => m.permissions.map((p) => p.key))), [modules]);
  const sensitiveKeys = useMemo(
    () => new Set(modules.flatMap((m) => m.permissions.filter((p) => p.sensitive).map((p) => p.key))),
    [modules],
  );
  const isGrantable = (key: string) => !!user?.permissions.includes(key);
  const readOnly = !can("roles.manage") || !!initial?.isSystem;
  const creating = !roleId;

  const startTemplate = creating && !initial ? templates.find((t) => t.key === initialTemplateKey) : undefined;
  const [appliedTemplate, setAppliedTemplate] = useState<RoleTemplate | undefined>(startTemplate);
  const [name, setName] = useState(initial?.name ?? startTemplate?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? startTemplate?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set((initial?.permissions ?? startTemplate?.permissions ?? []).filter((k) => allKeys.has(k))),
  );

  const applyTemplate = (template: RoleTemplate | undefined) => {
    // Keep a name the admin typed; replace one that came from the previous template.
    if (!name.trim() || name === appliedTemplate?.name) setName(template?.name ?? "");
    if (!description.trim() || description === appliedTemplate?.description) setDescription(template?.description ?? "");
    const granted = (template?.permissions ?? []).filter((k) => allKeys.has(k) && isGrantable(k));
    setSelected(new Set(granted));
    setAppliedTemplate(template);
    const skipped = (template?.permissions.length ?? 0) - granted.length;
    if (template) {
      notify(
        skipped > 0
          ? `Loaded "${template.name}". ${skipped} privilege(s) you don't hold were left out.`
          : `Loaded "${template.name}" — review the privileges below`,
        "info",
      );
    }
  };

  const initialSelection = useMemo(() => new Set(initial?.permissions ?? []), [initial]);
  const changed =
    creating ||
    name !== initial?.name ||
    (description || null) !== (initial?.description ?? null) ||
    selected.size !== initialSelection.size ||
    [...selected].some((k) => !initialSelection.has(k));

  const selectedSensitive = [...selected].filter((k) => sensitiveKeys.has(k));

  const save = async () => {
    try {
      const saved = await saveRole.mutateAsync({
        id: roleId,
        input: { name: name.trim(), description: description.trim() || null, permissions: [...selected] },
      });
      notify(creating ? `Role "${saved.name}" created` : `Role "${saved.name}" saved`);
      navigate("/admin/roles");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  const title = creating ? "New role" : readOnly ? initial?.name ?? "Role" : `Edit ${initial?.name}`;

  return (
    <>
      <Button component={RouterLink} to="/admin/roles" startIcon={<ArrowBackIcon />} sx={{ mb: 1, ml: -1 }}>
        Roles
      </Button>
      <PageHeader
        title={title}
        subtitle={
          creating
            ? "Start from a template to pre-select typical privileges, then check or uncheck to fit your hospital."
            : undefined
        }
        actions={
          !readOnly && (
            <>
              <Button onClick={() => navigate("/admin/roles")}>Cancel</Button>
              <Button variant="contained" onClick={save} loading={saveRole.isPending} disabled={!name.trim() || !changed}>
                {creating ? "Create role" : "Save changes"}
              </Button>
            </>
          )
        }
      />

      {initial?.isSystem && (
        <Alert severity="info" sx={{ mb: 2 }}>
          This built-in role always has every privilege and cannot be changed.
        </Alert>
      )}
      {!initial?.isSystem && readOnly && (
        <Alert severity="info" sx={{ mb: 2 }}>
          You can view this role but not change it.
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2} sx={{ position: { md: "sticky" }, top: { md: 88 } }}>
            <Card>
              <CardHeader title="Details" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
              <CardContent sx={{ pt: 0 }}>
                <Stack spacing={2}>
                  <TextField
                    label="Role name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={readOnly}
                    required
                    slotProps={{ htmlInput: { maxLength: 60 } }}
                  />
                  <TextField
                    label="Description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={readOnly}
                    multiline
                    minRows={2}
                    slotProps={{ htmlInput: { maxLength: 255 } }}
                  />
                </Stack>
              </CardContent>
            </Card>

            {creating && !initial && (
              <Card>
                <CardHeader title="Start from a template" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
                <CardContent sx={{ pt: 0 }}>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                    <Chip
                      label="Blank"
                      onClick={() => applyTemplate(undefined)}
                      color={!appliedTemplate ? "primary" : "default"}
                      variant={!appliedTemplate ? "filled" : "outlined"}
                    />
                    {templates.map((template) => (
                      <Chip
                        key={template.key}
                        label={template.name}
                        title={template.description}
                        onClick={() => applyTemplate(template)}
                        color={appliedTemplate?.key === template.key ? "primary" : "default"}
                        variant={appliedTemplate?.key === template.key ? "filled" : "outlined"}
                      />
                    ))}
                  </Box>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent>
                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                  {selected.size} of {allKeys.size} privileges
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={(selected.size / Math.max(allKeys.size, 1)) * 100}
                  sx={{ my: 1.5, height: 6, borderRadius: 3 }}
                />
                {selectedSensitive.length > 0 && (
                  <>
                    <Divider sx={{ my: 1.5 }} />
                    <Typography variant="body2" color="warning.main" sx={{ fontWeight: 600, mb: 1 }}>
                      {selectedSensitive.length} sensitive privilege{selectedSensitive.length === 1 ? "" : "s"}
                    </Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                      {selectedSensitive.map((key) => (
                        <Chip key={key} size="small" label={key} variant="outlined" color="warning" />
                      ))}
                    </Box>
                  </>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 8 }}>
          <Card>
            <CardHeader title="Privileges" titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
            <CardContent sx={{ pt: 0 }}>
              <PermissionMatrix
                modules={modules}
                selected={selected}
                onChange={setSelected}
                readOnly={readOnly}
                isGrantable={isGrantable}
              />
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </>
  );
};
