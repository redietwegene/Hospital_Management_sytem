import CheckIcon from "@mui/icons-material/Check";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import SettingsBrightnessIcon from "@mui/icons-material/SettingsBrightness";
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from "@mui/material";
import { useColorScheme } from "@mui/material/styles";
import { useState } from "react";

type Mode = "light" | "dark" | "system";

const OPTIONS: { mode: Mode; label: string; icon: React.ReactNode }[] = [
  { mode: "light", label: "Light", icon: <LightModeIcon fontSize="small" /> },
  { mode: "dark", label: "Dark", icon: <DarkModeIcon fontSize="small" /> },
  { mode: "system", label: "Same as device", icon: <SettingsBrightnessIcon fontSize="small" /> },
];

// Light / dark / follow-the-device switch. MUI remembers the choice in this browser (localStorage),
// so each workstation keeps its own setting (e.g. dark at a night-shift nurses' station).
export const ThemeModeToggle = () => {
  const { mode, systemMode, setMode } = useColorScheme();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  // `mode` is undefined for a moment on first render.
  if (!mode) return null;
  const shown = mode === "system" ? systemMode : mode;

  return (
    <>
      <Tooltip title="Theme">
        <IconButton onClick={(e) => setAnchor(e.currentTarget)} aria-label="Change theme">
          {shown === "dark" ? <DarkModeIcon /> : <LightModeIcon />}
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {OPTIONS.map((option) => (
          <MenuItem
            key={option.mode}
            selected={mode === option.mode}
            onClick={() => {
              setMode(option.mode);
              setAnchor(null);
            }}
          >
            <ListItemIcon>{option.icon}</ListItemIcon>
            <ListItemText>{option.label}</ListItemText>
            {mode === option.mode && <CheckIcon fontSize="small" sx={{ ml: 2 }} />}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};
