import { VitalsInput } from "./triage.validation.js";

// BMI from weight and height, rounded to one decimal; null if either is missing.
export const bmi = (weightKg?: number | null, heightCm?: number | null) => {
  if (!weightKg || !heightCm) return null;
  const meters = heightCm / 100;
  return Math.round((weightKg / (meters * meters)) * 10) / 10;
};

export const hasAnyVital = (vitals: VitalsInput | undefined) =>
  !!vitals && Object.values(vitals).some((value) => value !== null && value !== undefined);
