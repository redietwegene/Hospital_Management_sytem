import { createTheme } from "@mui/material/styles";

// Clinical design system, in the spirit of established hospital software (Epic, Cerner, OpenMRS):
//  • one calm clinical blue for actions and "where am I", never decoration;
//  • neutral slate surfaces in layers (page → panel → raised), never pure black or pure white
//    backgrounds, so long shifts are easy on the eyes;
//  • red / amber / green reserved for clinical and payment status so they always mean something;
//  • compact, legible type with tabular numbers for MRNs, vitals and amounts.

const font = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: "#0B63B6", light: "#3D86CC", dark: "#084A89", contrastText: "#FFFFFF" },
        secondary: { main: "#0E7C86", contrastText: "#FFFFFF" },
        success: { main: "#1B7F4C" },
        warning: { main: "#B25E00" },
        error: { main: "#C2312F" },
        info: { main: "#0B6BCB" },
        background: { default: "#F3F5F8", paper: "#FFFFFF" },
        text: { primary: "#17212B", secondary: "#556170", disabled: "#98A2AE" },
        divider: "#E1E6EC",
        action: { hover: "rgba(23, 33, 43, 0.045)", selected: "rgba(11, 99, 182, 0.09)" },
      },
    },
    dark: {
      palette: {
        primary: { main: "#5AA6F0", light: "#86BEF4", dark: "#2F86D8", contrastText: "#06223D" },
        secondary: { main: "#4FC0C9", contrastText: "#052A2E" },
        success: { main: "#4CC38A" },
        warning: { main: "#F0A43C" },
        error: { main: "#F2726F" },
        info: { main: "#5AA6F0" },
        background: { default: "#0E1318", paper: "#151B22" },
        text: { primary: "#E4E9EF", secondary: "#9AA6B4", disabled: "#5D6977" },
        divider: "#26303B",
        action: { hover: "rgba(228, 233, 239, 0.06)", selected: "rgba(90, 166, 240, 0.16)" },
      },
    },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: font,
    fontSize: 14,
    h4: { fontWeight: 700, fontSize: "1.625rem", letterSpacing: "-0.01em" },
    h5: { fontWeight: 700, fontSize: "1.375rem", letterSpacing: "-0.01em" },
    h6: { fontWeight: 600, fontSize: "1.0625rem" },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600, fontSize: "0.8125rem" },
    body1: { fontSize: "0.9375rem" },
    body2: { fontSize: "0.875rem" },
    caption: { fontSize: "0.75rem" },
    overline: { fontWeight: 600, fontSize: "0.6875rem", letterSpacing: "0.08em", lineHeight: 1.6 },
    button: { textTransform: "none", fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontFeatureSettings: '"tnum" 1, "cv11" 1' },
        // Thin, unobtrusive scrollbars on long worklists.
        "*::-webkit-scrollbar": { width: 10, height: 10 },
        "*::-webkit-scrollbar-thumb": { backgroundColor: "rgba(127,137,150,0.35)", borderRadius: 8, border: "2px solid transparent", backgroundClip: "content-box" },
      },
    },

    // Surfaces: flat, bordered; no MUI dark-mode "elevation overlay" that turns panels muddy grey.
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: "none" } },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: 10 } },
    },
    MuiAppBar: {
      defaultProps: { elevation: 0, color: "inherit" },
      styleOverrides: {
        root: ({ theme }) => ({ backgroundColor: theme.vars.palette.background.paper, borderBottom: `1px solid ${theme.vars.palette.divider}` }),
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: ({ theme }) => ({ backgroundColor: theme.vars.palette.background.paper, borderRight: `1px solid ${theme.vars.palette.divider}` }),
      },
    },

    // Dialogs: header and footer bands, like the forms in clinical systems.
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          borderRadius: 12,
          border: `1px solid ${theme.vars.palette.divider}`,
          boxShadow: "0 24px 48px -12px rgba(10, 20, 30, 0.35)",
        }),
      },
    },
    MuiBackdrop: {
      styleOverrides: { root: { backgroundColor: "rgba(8, 14, 20, 0.55)", backdropFilter: "blur(2px)" }, invisible: { backgroundColor: "transparent", backdropFilter: "none" } },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: ({ theme }) => ({
          fontSize: "1.125rem",
          fontWeight: 700,
          padding: "16px 24px",
          borderBottom: `1px solid ${theme.vars.palette.divider}`,
        }),
      },
    },
    MuiDialogContent: {
      styleOverrides: { root: { padding: "20px 24px !important" } },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme }) => ({
          padding: "12px 24px",
          gap: 8,
          borderTop: `1px solid ${theme.vars.palette.divider}`,
          backgroundColor: theme.vars.palette.action.hover,
        }),
      },
    },

    // Buttons
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 8, paddingInline: 14, minHeight: 36 },
        sizeSmall: { minHeight: 30, paddingInline: 10 },
        // Disabled primary actions stay recognisable as the main action, just faded.
        contained: ({ theme }) => ({
          "&.MuiButton-colorPrimary.Mui-disabled": {
            backgroundColor: theme.vars.palette.primary.main,
            color: theme.vars.palette.primary.contrastText,
            opacity: 0.4,
          },
        }),
        outlined: ({ theme }) => ({ borderColor: theme.vars.palette.divider }),
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 8 } } },

    // Segmented controls (sex, date of birth / estimated age…): selected = clear blue tint.
    MuiToggleButtonGroup: {
      styleOverrides: { root: { borderRadius: 8 } },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          textTransform: "none",
          fontWeight: 500,
          color: theme.vars.palette.text.secondary,
          borderColor: theme.vars.palette.divider,
          paddingBlock: 7,
          "&.Mui-selected, &.Mui-selected:hover": {
            color: theme.vars.palette.primary.main,
            fontWeight: 600,
            backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)`,
            borderColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.5)`,
          },
        }),
      },
    },

    // Inputs: filled field on a slightly inset background in dark mode, white in light mode.
    MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundColor: theme.vars.palette.background.paper,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: theme.vars.palette.divider },
          "&:hover:not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline": { borderColor: theme.vars.palette.text.disabled },
          ...theme.applyStyles("dark", { backgroundColor: "#10161C" }),
        }),
      },
    },
    MuiInputLabel: {
      styleOverrides: { asterisk: ({ theme }) => ({ color: theme.vars.palette.error.main }) },
    },
    MuiFormHelperText: { styleOverrides: { root: { marginInline: 2 } } },

    // Collapsible sections
    MuiAccordion: {
      defaultProps: { disableGutters: true, elevation: 0 },
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundColor: theme.vars.palette.background.paper,
          border: `1px solid ${theme.vars.palette.divider}`,
          borderRadius: "8px !important",
          "&::before": { display: "none" },
        }),
      },
    },
    MuiAccordionSummary: {
      styleOverrides: {
        root: ({ theme }) => ({ minHeight: 44, borderRadius: 8, "&:hover": { backgroundColor: theme.vars.palette.action.hover } }),
      },
    },
    MuiAccordionDetails: {
      styleOverrides: { root: ({ theme }) => ({ borderTop: `1px solid ${theme.vars.palette.divider}`, paddingTop: 16 }) },
    },

    // Tables: worklists are read all day, so dense rows and a quiet header band.
    MuiTableCell: {
      styleOverrides: {
        root: ({ theme }) => ({ borderColor: theme.vars.palette.divider, paddingBlock: 10 }),
        head: ({ theme }) => ({
          fontSize: "0.72rem",
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: theme.vars.palette.text.secondary,
          backgroundColor: theme.vars.palette.action.hover,
          paddingBlock: 8,
        }),
      },
    },
    MuiTableRow: {
      styleOverrides: { root: ({ theme }) => ({ "&.MuiTableRow-hover:hover": { backgroundColor: theme.vars.palette.action.hover } }) },
    },

    MuiChip: {
      styleOverrides: { root: { borderRadius: 6, fontWeight: 600 }, sizeSmall: { height: 22, fontSize: "0.72rem" } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 8, alignItems: "flex-start" } },
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { fontSize: "0.75rem", borderRadius: 6 } },
    },
    MuiMenu: {
      styleOverrides: {
        paper: ({ theme }) => ({ border: `1px solid ${theme.vars.palette.divider}`, boxShadow: "0 12px 32px -8px rgba(10,20,30,0.3)" }),
      },
    },
    MuiListSubheader: {
      styleOverrides: { root: { fontSize: "0.6875rem", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", lineHeight: "32px" } },
    },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600, minHeight: 44 } } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 4 } } },
  },
});
