import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  InputAdornment,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import type { Permission, PermissionModule } from "../../../types/api";

interface PermissionMatrixProps {
  modules: PermissionModule[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  readOnly?: boolean;
  // Privileges the current user may not grant (they don't hold them). Already-selected ones stay removable.
  isGrantable?: (key: string) => boolean;
  // Privileges already given some other way (e.g. by the person's roles): shown ticked and locked.
  inherited?: ReadonlySet<string>;
  inheritedLabel?: string;
}

const NONE: ReadonlySet<string> = new Set();

const matches = (permission: Permission, moduleLabel: string, term: string) =>
  !term ||
  permission.description.toLowerCase().includes(term) ||
  permission.key.toLowerCase().includes(term) ||
  moduleLabel.toLowerCase().includes(term);

export const PermissionMatrix = ({
  modules,
  selected,
  onChange,
  readOnly,
  isGrantable = () => true,
  inherited = NONE,
  inheritedLabel = "from role",
}: PermissionMatrixProps) => {
  const has = (key: string) => selected.has(key) || inherited.has(key);
  const [search, setSearch] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const term = search.trim().toLowerCase();
  const visibleModules = useMemo(
    () =>
      modules
        .map((module) => ({
          ...module,
          visible: module.permissions.filter(
            (p) => matches(p, module.label, term) && (!selectedOnly || selected.has(p.key) || inherited.has(p.key)),
          ),
        }))
        .filter((module) => module.visible.length > 0),
    [modules, term, selectedOnly, selected, inherited],
  );

  const canToggle = (key: string) => !readOnly && !inherited.has(key) && (selected.has(key) || isGrantable(key));

  const toggle = (key: string) => {
    if (!canToggle(key)) return;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(next);
  };

  // Selects or clears every visible, changeable privilege of a module.
  const toggleModule = (permissions: Permission[], select: boolean) => {
    const next = new Set(selected);
    for (const p of permissions) {
      if (!canToggle(p.key)) continue;
      if (select) next.add(p.key);
      else next.delete(p.key);
    }
    onChange(next);
  };

  const toggleCollapsed = (key: string) => {
    const next = new Set(collapsed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCollapsed(next);
  };

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
        <TextField
          placeholder="Search privileges"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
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
        <FormControlLabel
          control={<Switch checked={selectedOnly} onChange={(e) => setSelectedOnly(e.target.checked)} />}
          label="Selected only"
          sx={{ flexShrink: 0 }}
        />
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Button size="small" onClick={() => setCollapsed(new Set())}>
            Expand all
          </Button>
          <Button size="small" onClick={() => setCollapsed(new Set(modules.map((m) => m.key)))}>
            Collapse all
          </Button>
        </Stack>
      </Stack>

      {visibleModules.length === 0 && (
        <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
          No privileges match.
        </Typography>
      )}

      <Box>
        {visibleModules.map((module) => {
          const selectedCount = module.permissions.filter((p) => has(p.key)).length;
          const allVisibleSelected = module.visible.every((p) => has(p.key));
          const someVisibleSelected = module.visible.some((p) => has(p.key));
          const allInherited = module.visible.every((p) => inherited.has(p.key));
          // While searching, keep matching modules open.
          const expanded = term ? true : !collapsed.has(module.key);

          return (
            <Accordion
              key={module.key}
              expanded={expanded}
              onChange={() => toggleCollapsed(module.key)}
              disableGutters
              variant="outlined"
              sx={{ "&:not(:last-of-type)": { borderBottom: 0 } }}
            >
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", width: "100%", pr: 1 }}>
                  <Checkbox
                    size="small"
                    checked={allVisibleSelected}
                    indeterminate={someVisibleSelected && !allVisibleSelected}
                    disabled={readOnly || allInherited}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleModule(module.visible, !allVisibleSelected)}
                    slotProps={{ input: { "aria-label": `Select all ${module.label} privileges` } }}
                  />
                  <Typography sx={{ fontWeight: 600, flexGrow: 1 }}>{module.label}</Typography>
                  <Chip
                    size="small"
                    label={`${selectedCount} / ${module.permissions.length}`}
                    color={selectedCount > 0 ? "primary" : "default"}
                    variant={selectedCount > 0 ? "filled" : "outlined"}
                  />
                </Stack>
              </AccordionSummary>
              <AccordionDetails sx={{ pt: 0 }}>
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, columnGap: 2 }}>
                  {module.visible.map((permission) => {
                    const grantable = canToggle(permission.key);
                    const fromElsewhere = inherited.has(permission.key);
                    const row = (
                      <FormControlLabel
                        key={permission.key}
                        disabled={!grantable}
                        sx={{ alignItems: "flex-start", m: 0, py: 0.5 }}
                        control={
                          <Checkbox
                            size="small"
                            checked={has(permission.key)}
                            onChange={() => toggle(permission.key)}
                            sx={{ mt: -0.5 }}
                          />
                        }
                        label={
                          <Box>
                            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                              <Typography variant="body2">{permission.description}</Typography>
                              {fromElsewhere && <Chip size="small" label={inheritedLabel} variant="outlined" />}
                              {permission.sensitive && (
                                <Tooltip title="Sensitive privilege: grant only to people who need it">
                                  <WarningAmberIcon color="warning" sx={{ fontSize: 16 }} />
                                </Tooltip>
                              )}
                            </Stack>
                            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>
                              {permission.key}
                            </Typography>
                          </Box>
                        }
                      />
                    );
                    return !readOnly && !grantable && !fromElsewhere ? (
                      <Tooltip key={permission.key} title="You can only grant privileges you have yourself" placement="top-start">
                        <span>{row}</span>
                      </Tooltip>
                    ) : (
                      row
                    );
                  })}
                </Box>
              </AccordionDetails>
            </Accordion>
          );
        })}
      </Box>
    </Stack>
  );
};
