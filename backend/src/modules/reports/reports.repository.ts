import { prisma } from "../../config/database.js";

// Dates are compared as calendar days in the facility's time zone ("AT TIME ZONE"), so a visit at
// 23:30 local time counts on that day whatever the server's clock says. Cancelled visits are left out.
export const reportsRepository = {
  attendance: (facilityId: string, timeZone: string, from: string, to: string) =>
    prisma.$queryRaw<
      {
        day: string;
        total: bigint;
        outpatient: bigint;
        emergency: bigint;
        inpatient: bigint;
        new_patients: bigint;
        triage_emergency: bigint;
        triage_urgent: bigint;
        triage_standard: bigint;
        triage_non_urgent: bigint;
        not_triaged: bigint;
      }[]
    >`
      SELECT to_char((v."started_at" AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "day",
        count(*) AS "total",
        count(*) FILTER (WHERE v."type" = 'outpatient') AS "outpatient",
        count(*) FILTER (WHERE v."type" = 'emergency') AS "emergency",
        count(*) FILTER (WHERE v."type" = 'inpatient') AS "inpatient",
        count(*) FILTER (WHERE NOT EXISTS (
          SELECT 1 FROM "visits" e WHERE e."patient_id" = v."patient_id" AND e."started_at" < v."started_at"
        )) AS "new_patients",
        count(*) FILTER (WHERE v."triage_category" = 'emergency') AS "triage_emergency",
        count(*) FILTER (WHERE v."triage_category" = 'urgent') AS "triage_urgent",
        count(*) FILTER (WHERE v."triage_category" = 'standard') AS "triage_standard",
        count(*) FILTER (WHERE v."triage_category" = 'non_urgent') AS "triage_non_urgent",
        count(*) FILTER (WHERE v."triage_category" IS NULL) AS "not_triaged"
      FROM "visits" v
      WHERE v."facility_id" = ${facilityId}::uuid AND v."status" <> 'cancelled'
        AND (v."started_at" AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1 ORDER BY 1`,

  // One row per diagnosis (ICD-10 code, or the free-text title when there is no code), with sex and
  // age at the visit — the breakdown health-ministry morbidity reports ask for.
  diagnoses: (facilityId: string, timeZone: string, from: string, to: string) =>
    prisma.$queryRaw<
      {
        code: string | null;
        title: string;
        total: bigint;
        confirmed: bigint;
        female: bigint;
        male: bigint;
        other_sex: bigint;
        under5: bigint;
        age5to14: bigint;
        age15plus: bigint;
        age_unknown: bigint;
      }[]
    >`
      WITH d AS (
        SELECT dg."code", dg."title", dg."certainty", p."sex",
          -- Free text that differs only in case or spacing is the same diagnosis.
          lower(btrim(regexp_replace(dg."title", '\\s+', ' ', 'g'))) AS "norm",
          CASE WHEN p."birth_date" IS NULL THEN NULL
               ELSE date_part('year', age((v."started_at" AT TIME ZONE ${timeZone})::date, p."birth_date")) END AS "age"
        FROM "diagnoses" dg
        JOIN "visits" v ON v."id" = dg."visit_id"
        JOIN "patients" p ON p."id" = dg."patient_id"
        WHERE v."facility_id" = ${facilityId}::uuid AND v."status" <> 'cancelled' AND dg."removed_at" IS NULL
          AND (v."started_at" AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
      )
      SELECT "code", min(btrim("title")) AS "title",
        count(*) AS "total",
        count(*) FILTER (WHERE "certainty" = 'confirmed') AS "confirmed",
        count(*) FILTER (WHERE "sex" = 'female') AS "female",
        count(*) FILTER (WHERE "sex" = 'male') AS "male",
        count(*) FILTER (WHERE "sex" NOT IN ('female', 'male')) AS "other_sex",
        count(*) FILTER (WHERE "age" < 5) AS "under5",
        count(*) FILTER (WHERE "age" BETWEEN 5 AND 14) AS "age5to14",
        count(*) FILTER (WHERE "age" >= 15) AS "age15plus",
        count(*) FILTER (WHERE "age" IS NULL) AS "age_unknown"
      FROM d
      GROUP BY "code", CASE WHEN "code" IS NULL THEN "norm" END
      ORDER BY "total" DESC, "code" NULLS LAST, min("title")`,

  // Money received, per day and payment method, and per cashier. By the day it was received.
  cashierByDay: (facilityId: string, timeZone: string, from: string, to: string) =>
    prisma.$queryRaw<{ day: string; currency: string; method: string; receipts: bigint; amount_minor: bigint }[]>`
      SELECT to_char((pm."received_at" AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "day", pm."currency", pm."method"::text AS "method",
        count(*) AS "receipts", sum(pm."amount_minor") AS "amount_minor"
      FROM "payments" pm JOIN "visits" v ON v."id" = pm."visit_id"
      WHERE v."facility_id" = ${facilityId}::uuid
        AND (pm."received_at" AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,

  refundsByDay: (facilityId: string, timeZone: string, from: string, to: string) =>
    prisma.$queryRaw<{ day: string; currency: string; refunds: bigint; amount_minor: bigint }[]>`
      SELECT to_char((r."refunded_at" AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "day", r."currency",
        count(*) AS "refunds", sum(r."amount_minor") AS "amount_minor"
      FROM "refunds" r JOIN "visits" v ON v."id" = r."visit_id"
      WHERE v."facility_id" = ${facilityId}::uuid
        AND (r."refunded_at" AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1, 2 ORDER BY 1, 2`,

  cashierByStaff: (facilityId: string, timeZone: string, from: string, to: string) =>
    prisma.$queryRaw<{ user_id: string | null; given_name: string | null; family_name: string | null; currency: string; receipts: bigint; amount_minor: bigint }[]>`
      SELECT pm."received_by" AS "user_id", u."given_name", u."family_name", pm."currency",
        count(*) AS "receipts", sum(pm."amount_minor") AS "amount_minor"
      FROM "payments" pm JOIN "visits" v ON v."id" = pm."visit_id"
      LEFT JOIN "users" u ON u."id" = pm."received_by"
      WHERE v."facility_id" = ${facilityId}::uuid
        AND (pm."received_at" AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1, 2, 3, 4 ORDER BY "amount_minor" DESC`,
};
