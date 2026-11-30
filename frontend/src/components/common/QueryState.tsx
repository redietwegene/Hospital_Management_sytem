import { Alert, Box, Button, CircularProgress } from "@mui/material";
import { errorMessage } from "../../services/http/errors";

export const Loading = () => (
  <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
    <CircularProgress />
  </Box>
);

export const LoadError = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => (
  <Alert
    severity="error"
    action={
      onRetry && (
        <Button color="inherit" size="small" onClick={onRetry}>
          Retry
        </Button>
      )
    }
  >
    {errorMessage(error)}
  </Alert>
);
