-- Emergency / urgent patients are now treated before paying: release those already being held.
-- Their fees stay unpaid on the bill; only the hold is removed. Each release is audited.
WITH held AS (
  SELECT v."id", v."patient_id", v."triage_category"
  FROM "visits" v
  WHERE v."status" = 'active'
    AND v."triage_category" IN ('emergency', 'urgent')
    AND (
      EXISTS (SELECT 1 FROM "queue_entries" q WHERE q."visit_id" = v."id" AND q."awaiting_payment")
      OR EXISTS (SELECT 1 FROM "charges" c WHERE c."visit_id" = v."id" AND c."status" = 'unpaid' AND c."queue_entry_id" IS NOT NULL)
    )
), entries AS (
  UPDATE "queue_entries" q SET "awaiting_payment" = false
  FROM held WHERE q."visit_id" = held."id" AND q."awaiting_payment"
), fees AS (
  UPDATE "charges" c SET "queue_entry_id" = NULL
  FROM held WHERE c."visit_id" = held."id" AND c."status" = 'unpaid' AND c."queue_entry_id" IS NOT NULL
)
INSERT INTO "audit_logs" ("id", "action", "entity_type", "entity_id", "patient_id", "metadata")
SELECT gen_random_uuid(), 'visit.payment_hold.released', 'visit', held."id"::text, held."patient_id",
       jsonb_build_object('reason', 'triage_category', 'category', held."triage_category", 'via', 'migration')
FROM held;
