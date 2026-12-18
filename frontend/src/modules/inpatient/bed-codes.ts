// Turns what the user types into bed codes: "B1-B4, B7" → B1, B2, B3, B4, B7.
// A range keeps leading zeros ("01-03" → 01, 02, 03); a prefix may be repeated or not ("B1-B4", "B1-4").
export const MAX_BEDS_AT_ONCE = 100;

export const expandBedCodes = (text: string): { codes: string[]; error: string | null } => {
  const codes: string[] = [];
  for (const raw of text.split(/[,\n;]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const range = /^(.*?)(\d+)\s*[-–]\s*(.*?)(\d+)$/.exec(part);
    if (range && (range[3] === "" || range[3] === range[1])) {
      const [, prefix, from, , to] = range;
      const start = Number(from);
      const end = Number(to);
      if (end < start) return { codes: [], error: `“${part}” counts down: write the smaller number first` };
      if (end - start + 1 + codes.length > MAX_BEDS_AT_ONCE) return { codes: [], error: `At most ${MAX_BEDS_AT_ONCE} beds at a time` };
      const width = from.startsWith("0") ? from.length : 0;
      for (let n = start; n <= end; n++) codes.push(`${prefix}${String(n).padStart(width, "0")}`);
    } else {
      codes.push(part);
    }
  }
  if (codes.length > MAX_BEDS_AT_ONCE) return { codes: [], error: `At most ${MAX_BEDS_AT_ONCE} beds at a time` };
  const seen = new Set<string>();
  for (const code of codes) {
    if (code.length > 20) return { codes: [], error: `“${code}” is too long (20 characters at most)` };
    if (!/^[A-Za-z0-9 ._-]+$/.test(code)) return { codes: [], error: `“${code}” can only use letters, digits, space, dot, dash or underscore` };
    if (seen.has(code.toUpperCase())) return { codes: [], error: `${code} is listed twice` };
    seen.add(code.toUpperCase());
  }
  return { codes, error: null };
};
