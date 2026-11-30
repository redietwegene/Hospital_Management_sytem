import {
  Alert,
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  TextField,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import type { Facility } from "../../../types/api";
import { useSaveFacility, type FacilityInput } from "../settings.api";

const TIME_ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone")];
const CURRENCIES = Intl.supportedValuesOf("currency");
const CALENDARS = Intl.supportedValuesOf("calendar");

const displayName = (type: "currency" | "calendar", code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type }).of(code) ?? code;
  } catch {
    return code;
  }
};

const EMPTY: FacilityInput = {
  code: "",
  name: "",
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
  locale: navigator.language || "en",
  currency: "USD",
  calendar: "gregory",
  addressLine1: null,
  addressLine2: null,
  city: null,
  region: null,
  country: null,
  phone: null,
  email: null,
  isActive: true,
};

const nullIfEmpty = (value: string | null) => (value?.trim() ? value.trim() : null);

export const FacilityDialog = ({ facility, onClose }: { facility?: Facility; onClose: () => void }) => {
  const notify = useNotify();
  const save = useSaveFacility();
  const [form, setForm] = useState<FacilityInput>(() => (facility ? { ...facility } : EMPTY));
  const [error, setError] = useState<string | null>(null);

  const calendarOptions = useMemo(() => CALENDARS.map((c) => ({ code: c, label: displayName("calendar", c) })), []);
  const set = <K extends keyof FacilityInput>(key: K, value: FacilityInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    setError(null);
    try {
      const input: FacilityInput = {
        ...form,
        addressLine1: nullIfEmpty(form.addressLine1),
        addressLine2: nullIfEmpty(form.addressLine2),
        city: nullIfEmpty(form.city),
        region: nullIfEmpty(form.region),
        country: nullIfEmpty(form.country),
        phone: nullIfEmpty(form.phone),
        email: nullIfEmpty(form.email),
      };
      await save.mutateAsync({ id: facility?.id, input });
      notify(facility ? "Facility saved" : "Facility created");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const text = (key: keyof FacilityInput, label: string, size = 6, extra: object = {}) => (
    <Grid size={{ xs: 12, sm: size }}>
      <TextField
        label={label}
        value={(form[key] as string | null) ?? ""}
        onChange={(e) => set(key, e.target.value as never)}
        {...extra}
      />
    </Grid>
  );

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>{facility ? `Edit ${facility.name}` : "New facility"}</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2, whiteSpace: "pre-line" }}>
            {error}
          </Alert>
        )}
        <Grid container spacing={2} sx={{ pt: 1 }}>
          {text("name", "Facility name", 8, { required: true })}
          {text("code", "Code", 4, { required: true, helperText: "Short code, e.g. MAIN" })}
          <Grid size={{ xs: 12, sm: 6 }}>
            <Autocomplete
              options={TIME_ZONES}
              value={form.timeZone}
              onChange={(_e, v) => v && set("timeZone", v)}
              disableClearable
              renderInput={(params) => <TextField {...params} label="Time zone" size="small" />}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Autocomplete
              options={CURRENCIES}
              value={form.currency}
              onChange={(_e, v) => v && set("currency", v)}
              getOptionLabel={(c) => `${c} — ${displayName("currency", c)}`}
              disableClearable
              renderInput={(params) => <TextField {...params} label="Currency" size="small" />}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField select label="Calendar" value={form.calendar} onChange={(e) => set("calendar", e.target.value)}>
              {calendarOptions.map((c) => (
                <MenuItem key={c.code} value={c.code}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          {text("locale", "Language / locale", 3, { helperText: "e.g. en, am-ET, fr" })}
          {text("country", "Country", 3, { helperText: "ISO code, e.g. ET", slotProps: { htmlInput: { maxLength: 2 } } })}
          {text("addressLine1", "Address line 1")}
          {text("addressLine2", "Address line 2")}
          {text("city", "City", 4)}
          {text("region", "Region / state", 4)}
          {text("phone", "Phone", 4)}
          {text("email", "Email", 6)}
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={submit} loading={save.isPending} disabled={!form.name.trim() || !form.code.trim()}>
          {facility ? "Save" : "Create facility"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
