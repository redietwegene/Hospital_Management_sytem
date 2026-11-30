import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useNotify } from "../../../components/common/notifier-context";

// Shows a temporary password once, so it can be handed to the staff member.
export const CredentialsDialog = ({
  username,
  password,
  onClose,
}: {
  username: string;
  password: string;
  onClose: () => void;
}) => {
  const notify = useNotify();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Username: ${username}\nTemporary password: ${password}`);
      notify("Copied");
    } catch {
      notify("Copy failed — write the password down instead", "warning");
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Sign-in details</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Alert severity="warning">This password is shown only once. The user must change it at first sign-in.</Alert>
          <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Username
            </Typography>
            <Typography sx={{ fontFamily: "monospace", fontSize: 18 }}>{username}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Temporary password
            </Typography>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Typography sx={{ fontFamily: "monospace", fontSize: 18 }}>{password}</Typography>
              <Tooltip title="Copy">
                <IconButton onClick={copy}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onClose}>
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
};
