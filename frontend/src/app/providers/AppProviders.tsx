import { CssBaseline, ThemeProvider } from "@mui/material";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { NotifierProvider } from "../../components/common/NotifierProvider";
import { AuthProvider } from "../../modules/auth/AuthProvider";
import { ApiError } from "../../services/http/errors";
import { theme } from "../theme";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Retrying won't fix a 4xx (permission, validation, not found).
      retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 2,
    },
  },
});

export const AppProviders = ({ children }: { children: ReactNode }) => (
  <ThemeProvider theme={theme} defaultMode="system">
    <CssBaseline />
    <QueryClientProvider client={queryClient}>
      <NotifierProvider>
        <AuthProvider>{children}</AuthProvider>
      </NotifierProvider>
    </QueryClientProvider>
  </ThemeProvider>
);
