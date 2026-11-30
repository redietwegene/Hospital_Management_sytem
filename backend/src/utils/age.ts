// Whole years between a birth date and now (or another date).
export const ageInYears = (birthDate: Date | null, at: Date = new Date()) => {
  if (!birthDate) return null;
  let years = at.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    at.getUTCMonth() < birthDate.getUTCMonth() ||
    (at.getUTCMonth() === birthDate.getUTCMonth() && at.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) years -= 1;
  return Math.max(years, 0);
};

// Birth date for an estimated age ("about 40 years", "about 6 months"), counted back from today.
export const birthDateFromAge = (years: number, months = 0, today: Date = new Date()) => {
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  date.setUTCMonth(date.getUTCMonth() - (years * 12 + months));
  return date;
};

export const digitsOnly = (value: string) => value.replace(/\D/g, "");
