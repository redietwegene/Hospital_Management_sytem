import LocalHospitalIcon from "@mui/icons-material/LocalHospital";
import MenuIcon from "@mui/icons-material/Menu";
import {
  AppBar,
  Avatar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../../modules/auth/auth-context";
import { LocationSwitcher } from "./LocationSwitcher";
import { NAVIGATION } from "./navigation";
import { ThemeModeToggle } from "./ThemeModeToggle";

const DRAWER_WIDTH = 260;

const SidebarContent = ({ onNavigate }: { onNavigate: () => void }) => {
  const { can, location } = useAuth();
  const visible = (item: (typeof NAVIGATION)[number]["items"][number]) =>
    (!item.permissions || can(...item.permissions)) &&
    (!item.anyPermissions || item.anyPermissions.some((p) => can(p))) &&
    (!item.needsServiceLocation || (location?.services.length ?? 0) > 0);
  const sections = NAVIGATION.map((section) => ({ ...section, items: section.items.filter(visible) })).filter(
    (section) => section.items.length > 0,
  );

  return (
    <>
      <Toolbar sx={{ gap: 1.5, minHeight: { xs: 60 } }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: 2,
            display: "grid",
            placeItems: "center",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            flexShrink: 0,
          }}
        >
          <LocalHospitalIcon fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap sx={{ lineHeight: 1.2 }}>
            HMS
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ lineHeight: 1.3 }}>
            {location?.facility.name ?? "Hospital Management"}
          </Typography>
        </Box>
      </Toolbar>
      <Divider />
      <Box component="nav" sx={{ overflowY: "auto", py: 1, flexGrow: 1 }}>
        {sections.map((section, index) => (
          <List
            key={section.title ?? index}
            dense
            disablePadding
            sx={{ mb: 1 }}
            subheader={
              section.title ? (
                <ListSubheader disableSticky sx={{ bgcolor: "transparent", color: "text.secondary", px: 2.5, mt: 0.5 }}>
                  {section.title}
                </ListSubheader>
              ) : undefined
            }
          >
            {section.items.map((item) => (
              <ListItemButton
                key={item.to}
                component={NavLink}
                to={item.to}
                end={item.to === "/"}
                onClick={onNavigate}
                sx={{
                  mx: 1,
                  my: 0.25,
                  borderRadius: 2,
                  color: "text.secondary",
                  position: "relative",
                  "& .MuiListItemIcon-root": { color: "text.secondary", minWidth: 36 },
                  "& .MuiListItemText-primary": { fontWeight: 500, fontSize: "0.875rem" },
                  "&:hover": { color: "text.primary", "& .MuiListItemIcon-root": { color: "text.primary" } },
                  "&.active": {
                    bgcolor: "action.selected",
                    color: "primary.main",
                    "& .MuiListItemIcon-root": { color: "primary.main" },
                    "& .MuiListItemText-primary": { fontWeight: 600 },
                    // Edge marker, as in clinical navigation bars.
                    "&::before": {
                      content: '""',
                      position: "absolute",
                      left: -8,
                      top: 8,
                      bottom: 8,
                      width: 3,
                      borderRadius: 2,
                      bgcolor: "primary.main",
                    },
                  },
                }}
              >
                <ListItemIcon>{item.icon}</ListItemIcon>
                <ListItemText primary={item.label} />
              </ListItemButton>
            ))}
          </List>
        ))}
      </Box>
    </>
  );
};

export const AppLayout = () => {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = `${user?.givenName[0] ?? ""}${user?.familyName[0] ?? ""}`.toUpperCase();

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="fixed"
        sx={{
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          ml: { md: `${DRAWER_WIDTH}px` },
        }}
      >
        <Toolbar sx={{ minHeight: { xs: 60 }, gap: 1 }}>
          {!desktop && (
            <IconButton edge="start" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <MenuIcon />
            </IconButton>
          )}
          <LocationSwitcher />
          <Box sx={{ flexGrow: 1 }} />
          <ThemeModeToggle />
          <Divider orientation="vertical" flexItem sx={{ my: 1.5, mx: 0.5 }} />
          <Box
            component="button"
            type="button"
            onClick={(e: React.MouseEvent<HTMLElement>) => setMenuAnchor(e.currentTarget)}
            aria-label="Account menu"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              border: 0,
              background: "none",
              color: "inherit",
              font: "inherit",
              cursor: "pointer",
              borderRadius: 2,
              px: 1,
              py: 0.5,
              "&:hover": { bgcolor: "action.hover" },
            }}
          >
            <Box sx={{ textAlign: "right", display: { xs: "none", sm: "block" } }}>
              <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.25 }}>
                {user?.givenName} {user?.familyName}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ lineHeight: 1.25, maxWidth: 200 }}>
                {user?.roles.map((r) => r.name).join(", ") || "No role"}
              </Typography>
            </Box>
            <Avatar sx={{ width: 34, height: 34, bgcolor: "primary.main", color: "primary.contrastText", fontSize: 13, fontWeight: 700 }}>
              {initials}
            </Avatar>
          </Box>
          <Menu
            anchorEl={menuAnchor}
            open={!!menuAnchor}
            onClose={() => setMenuAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="subtitle2">
                {user?.givenName} {user?.familyName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {user?.roles.map((r) => r.name).join(", ") || "No roles"}
              </Typography>
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                navigate("/change-password");
              }}
            >
              Change password
            </MenuItem>
            <MenuItem onClick={() => logout()}>Sign out</MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Box component="aside" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant={desktop ? "permanent" : "temporary"}
          open={desktop || mobileOpen}
          onClose={() => setMobileOpen(false)}
          sx={{ "& .MuiDrawer-paper": { width: DRAWER_WIDTH, boxSizing: "border-box", display: "flex", flexDirection: "column" } }}
        >
          <SidebarContent onNavigate={() => setMobileOpen(false)} />
        </Drawer>
      </Box>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, px: { xs: 2, sm: 3, lg: 4 }, pb: 4 }}>
        <Toolbar sx={{ minHeight: { xs: 60 }, mb: 3 }} />
        <Outlet />
      </Box>
    </Box>
  );
};
