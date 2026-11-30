import { Alert, Snackbar } from "@mui/material";
import { useCallback, useState, type ReactNode } from "react";
import { NotifierContext, type NotifySeverity } from "./notifier-context";

interface Notice {
  key: number;
  message: string;
  severity: NotifySeverity;
}

export const NotifierProvider = ({ children }: { children: ReactNode }) => {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback((message: string, severity: NotifySeverity = "success") => {
    setNotice({ key: Date.now(), message, severity });
  }, []);

  return (
    <NotifierContext.Provider value={notify}>
      {children}
      <Snackbar
        key={notice?.key}
        open={!!notice}
        autoHideDuration={notice?.severity === "error" ? 8000 : 4000}
        onClose={(_e, reason) => reason !== "clickaway" && setNotice(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        {notice ? (
          <Alert severity={notice.severity} variant="filled" onClose={() => setNotice(null)} sx={{ whiteSpace: "pre-line" }}>
            {notice.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </NotifierContext.Provider>
  );
};
