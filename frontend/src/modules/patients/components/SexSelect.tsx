import { MenuItem, TextField } from "@mui/material";
import type { Sex } from "../../../types/api";
import { sexLabel } from "../patients.api";

const OPTIONS: Sex[] = ["female", "male", "other", "unknown"];

export const SexSelect = ({ value, onChange }: { value: Sex; onChange: (sex: Sex) => void }) => (
  <TextField select label="Sex" value={value} onChange={(e) => onChange(e.target.value as Sex)}>
    {OPTIONS.map((sex) => (
      <MenuItem key={sex} value={sex}>
        {sexLabel(sex)}
      </MenuItem>
    ))}
  </TextField>
);
