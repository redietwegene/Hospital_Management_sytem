import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import type { Destination, QueueItem } from "../../../types/api";
import { fullName } from "../../patients/patients.api";
import { useCompleteEntry } from "../registration.api";
import { DestinationPicker } from "./DestinationPicker";

// Finish this step: send the patient on to another queue, or end the visit.
export const CompleteDialog = ({
  entry,
  onClose,
  onDone,
}: {
  entry: Pick<QueueItem, "id" | "patient">;
  onClose: () => void;
  // Called after the step was finished (not when the dialog is just closed).
  onDone?: () => void;
}) => {
  const notify = useNotify();
  const complete = useCompleteEntry();
  const [mode, setMode] = useState<"send" | "end">("send");
  const [destination, setDestination] = useState<Destination | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const onDestination = useCallback((d: Destination | null) => setDestination(d), []);

  const submit = async () => {
    setError(null);
    try {
      await complete.mutateAsync({
        entryId: entry.id,
        next: mode === "send" && destination ? { ...destination, note: note.trim() || undefined } : undefined,
        endVisit: mode === "end",
      });
      notify(mode === "end" ? `Visit closed for ${fullName(entry.patient)}` : `${fullName(entry.patient)} sent on`);
      onDone?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open onClose={complete.isPending ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Done with {fullName(entry.patient)}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as "send" | "end")}>
            <FormControlLabel value="send" control={<Radio />} label="Send to the next step" />
            <FormControlLabel value="end" control={<Radio />} label="Patient leaves — close the visit" />
          </RadioGroup>
          {mode === "send" ? (
            <>
              <DestinationPicker patientId={entry.patient.id} value={destination} onChange={onDestination} />
              <TextField label="Note for the next desk" value={note} onChange={(e) => setNote(e.target.value)} multiline />
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              The patient will be removed from every queue they are still waiting in.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={complete.isPending}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={submit}
          loading={complete.isPending}
          disabled={mode === "send" && !destination}
        >
          {mode === "send" ? "Send" : "Close visit"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
