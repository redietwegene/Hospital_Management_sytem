import LocalHospitalIcon from "@mui/icons-material/LocalHospital";
import { Box, Card, CardContent, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { ThemeModeToggle } from "../../../components/layout/ThemeModeToggle";

// Centered card used by the sign-in and password screens.
export const AuthLayout = ({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) => (
  <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", bgcolor: "background.default", p: 2, position: "relative" }}>
    <Box sx={{ position: "absolute", top: 12, right: 12 }}>
      <ThemeModeToggle />
    </Box>
    <Card sx={{ width: "100%", maxWidth: 420 }}>
      <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
        <Stack spacing={3}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <LocalHospitalIcon color="primary" sx={{ fontSize: 36 }} />
            <Box>
              <Typography variant="h5">{title}</Typography>
              {subtitle && (
                <Typography variant="body2" color="text.secondary">
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Stack>
          {children}
        </Stack>
      </CardContent>
    </Card>
  </Box>
);
