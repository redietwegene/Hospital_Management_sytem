import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditIcon from "@mui/icons-material/Edit";
import LockIcon from "@mui/icons-material/Lock";
import SearchIcon from "@mui/icons-material/Search";
import VisibilityIcon from "@mui/icons-material/Visibility";
import {
  Button,
  Card,
  Chip,
  IconButton,
  InputAdornment,
  Stack,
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
import { Link as RouterLink, useNavigate } from "react-router";
import { useNotify } from "../../../components/common/notifier-context";
import { PageHeader } from "../../../components/common/PageHeader";
import { LoadError, Loading } from "../../../components/common/QueryState";
import { ConfirmDialog } from "../../../components/dialogs/ConfirmDialog";
import { errorMessage } from "../../../services/http/errors";
import type { Role } from "../../../types/api";
import { useAuth } from "../../auth/auth-context";
import { useDeleteRole, usePermissionCatalog, useRoles } from "../roles.api";

const deleteBlockedReason = (role: Role) => {
  if (role.isSystem) return "Built-in roles cannot be deleted";
  if (role.userCount > 0) return "Remove this role from all users first";
  return null;
};

export const RolesPage = () => {
  const { can } = useAuth();
  const canManage = can("roles.manage");
  const navigate = useNavigate();
  const notify = useNotify();
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  const deleteRole = useDeleteRole();
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState<Role | null>(null);

  const totalPermissions = catalog.data?.reduce((sum, m) => sum + m.permissions.length, 0);
  const term = search.trim().toLowerCase();
  const visible = (roles.data ?? []).filter(
    (r) => !term || r.name.toLowerCase().includes(term) || r.description?.toLowerCase().includes(term),
  );

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteRole.mutateAsync(toDelete.id);
      notify(`Role "${toDelete.name}" deleted`);
    } catch (err) {
      notify(errorMessage(err), "error");
    } finally {
      setToDelete(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Roles & privileges"
        subtitle="A role is a named set of privileges. Assign roles to staff to control what they can see and do."
        actions={
          canManage && (
            <Button variant="contained" startIcon={<AddIcon />} component={RouterLink} to="/admin/roles/new">
              New role
            </Button>
          )
        }
      />

      {roles.isPending ? (
        <Loading />
      ) : roles.isError ? (
        <LoadError error={roles.error} onRetry={() => roles.refetch()} />
      ) : (
        <Card>
          <Stack sx={{ p: 2 }}>
            <TextField
              placeholder="Search roles"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ maxWidth: { sm: 360 } }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Stack>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Role</TableCell>
                  <TableCell align="right">Privileges</TableCell>
                  <TableCell align="right">Staff</TableCell>
                  <TableCell align="right" sx={{ width: 150 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visible.map((role) => {
                  const blocked = deleteBlockedReason(role);
                  const editable = canManage && !role.isSystem;
                  return (
                    <TableRow key={role.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/admin/roles/${role.id}`)}>
                      <TableCell>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                          <Typography sx={{ fontWeight: 600 }}>{role.name}</Typography>
                          {role.isSystem && <Chip size="small" icon={<LockIcon />} label="Built-in" />}
                        </Stack>
                        {role.description && (
                          <Typography variant="body2" color="text.secondary">
                            {role.description}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {role.permissions.length}
                        {totalPermissions ? ` / ${totalPermissions}` : ""}
                      </TableCell>
                      <TableCell align="right">{role.userCount}</TableCell>
                      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                        <Tooltip title={editable ? "Edit" : "View"}>
                          <IconButton component={RouterLink} to={`/admin/roles/${role.id}`} size="small">
                            {editable ? <EditIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                          </IconButton>
                        </Tooltip>
                        {canManage && (
                          <Tooltip title="Duplicate">
                            <IconButton component={RouterLink} to={`/admin/roles/new?from=${role.id}`} size="small">
                              <ContentCopyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                        {canManage && (
                          <Tooltip title={blocked ?? "Delete"}>
                            <span>
                              <IconButton size="small" disabled={!!blocked} onClick={() => setToDelete(role)}>
                                <DeleteOutlinedIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {visible.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} align="center" sx={{ py: 6, color: "text.secondary" }}>
                      No roles found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Delete role?"
        message={`"${toDelete?.name}" will be permanently deleted.`}
        confirmLabel="Delete"
        destructive
        loading={deleteRole.isPending}
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </>
  );
};
