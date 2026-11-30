import { Alert, Button, Stack, TextField } from "@mui/material";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../auth-context";
import { AuthLayout } from "./AuthLayout";

// Mirrors the server's password policy so users see problems before submitting.
const passwordProblem = (password: string) => {
  if (password.length < 10) return "At least 10 characters";
  if (!/[A-Za-z]/.test(password)) return "Must contain a letter";
  if (!/[0-9]/.test(password)) return "Must contain a number";
  return null;
};

export const ChangePasswordPage = () => {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nextProblem = next ? passwordProblem(next) : null;
  const mismatch = confirm.length > 0 && confirm !== next;
  const forced = user?.mustChangePassword;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await changePassword(current, next);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Change password"
      subtitle={forced ? "Choose your own password before continuing" : "Other devices will be signed out"}
    >
      <Stack component="form" spacing={2} onSubmit={submit} noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          label="Current password"
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
          autoFocus
        />
        <TextField
          label="New password"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          error={!!nextProblem}
          helperText={nextProblem ?? "At least 10 characters, with letters and numbers"}
        />
        <TextField
          label="Confirm new password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          error={mismatch}
          helperText={mismatch ? "Passwords do not match" : " "}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          loading={submitting}
          disabled={!current || !next || !!nextProblem || next !== confirm}
        >
          Change password
        </Button>
        {forced ? (
          <Button onClick={() => logout()}>Sign out</Button>
        ) : (
          <Button onClick={() => navigate(-1)}>Cancel</Button>
        )}
      </Stack>
    </AuthLayout>
  );
};
