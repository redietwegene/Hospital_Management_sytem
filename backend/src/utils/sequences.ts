import { DbClient } from "../config/database.js";
import { AppError } from "./errors.js";

// Takes the next number of a counter atomically (safe with many clerks registering at once)
// and formats it, e.g. prefix "P" + padding 6 → "P000123".
export const nextFormattedNumber = async (db: DbClient, key: string) => {
  const rows = await db.$queryRaw<{ value: number; prefix: string; padding: number }[]>`
    UPDATE "number_sequences" SET "next_value" = "next_value" + 1, "updated_at" = now()
    WHERE "key" = ${key}
    RETURNING "next_value" - 1 AS "value", "prefix", "padding"`;
  const row = rows[0];
  if (!row) throw new AppError(500, "SEQUENCE_MISSING", `Number sequence "${key}" is not configured`);
  return `${row.prefix}${String(row.value).padStart(row.padding, "0")}`;
};
