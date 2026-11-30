// Amounts travel as whole numbers in the currency's minor unit (e.g. cents) to avoid rounding errors.

// Same rule as the server: prices and amounts are shown only to staff with a billing privilege.
export const seesMoney = (permissions: string[] | undefined) => !!permissions?.some((p) => p.startsWith("billing."));

const digitsCache = new Map<string, number>();

// Decimal places of a currency: 2 for USD/ETB, 0 for JPY, 3 for KWD…
export const fractionDigits = (currency: string) => {
  if (!digitsCache.has(currency)) {
    try {
      digitsCache.set(currency, new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
    } catch {
      digitsCache.set(currency, 2);
    }
  }
  return digitsCache.get(currency)!;
};

export const formatMoney = (minor: number, currency: string) => {
  const digits = fractionDigits(currency);
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, minimumFractionDigits: digits }).format(minor / 10 ** digits);
  } catch {
    return `${(minor / 10 ** digits).toFixed(digits)} ${currency}`;
  }
};

// "50", "50.5", "1,200.25" typed by a user → minor units; null if not a valid amount.
export const toMinor = (text: string, currency: string): number | null => {
  const cleaned = text.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d*)?$/.test(cleaned)) return null;
  const digits = fractionDigits(currency);
  return Math.round(Number(cleaned) * 10 ** digits);
};

export const toMajorText = (minor: number, currency: string) => (minor / 10 ** fractionDigits(currency)).toFixed(fractionDigits(currency));
