-- Fuzzy name matching for patient search and duplicate detection
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('female', 'male', 'other', 'unknown');

-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('outpatient', 'emergency');

-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('active', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "TriageCategory" AS ENUM ('emergency', 'urgent', 'standard', 'non_urgent');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('waiting', 'called', 'in_progress', 'completed', 'cancelled');

-- CreateTable
CREATE TABLE "location_routes" (
    "id" UUID NOT NULL,
    "from_location_id" UUID NOT NULL,
    "to_location_id" UUID NOT NULL,
    "service" "LocationService" NOT NULL,
    "min_age_years" INTEGER,
    "max_age_years" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "location_routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "number_sequences" (
    "key" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "padding" INTEGER NOT NULL DEFAULT 6,
    "next_value" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "mrn" TEXT NOT NULL,
    "given_name" TEXT NOT NULL,
    "middle_name" TEXT,
    "family_name" TEXT NOT NULL,
    "sex" "Sex" NOT NULL DEFAULT 'unknown',
    "birth_date" DATE,
    "birth_date_estimated" BOOLEAN NOT NULL DEFAULT false,
    "phone" TEXT NOT NULL,
    "phone_digits" TEXT NOT NULL,
    "email" TEXT,
    "address_line" TEXT,
    "city" TEXT,
    "region" TEXT,
    "country" CHAR(2),
    "occupation" TEXT,
    "notes" TEXT,
    "registered_facility_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_identifier_types" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pattern" TEXT,
    "is_unique" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "patient_identifier_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_identifiers" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_identifiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_contacts" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT,
    "phone" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "type" "VisitType" NOT NULL DEFAULT 'outpatient',
    "status" "VisitStatus" NOT NULL DEFAULT 'active',
    "triage_category" "TriageCategory",
    "check_in_location_id" UUID,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ,
    "created_by" UUID,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queue_entries" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "service" "LocationService" NOT NULL,
    "priority" "TriageCategory",
    "status" "QueueStatus" NOT NULL DEFAULT 'waiting',
    "from_location_id" UUID,
    "note" TEXT,
    "cancel_reason" TEXT,
    "entered_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "called_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "created_by" UUID,
    "called_by" UUID,
    "served_by" UUID,

    CONSTRAINT "queue_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vital_signs" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "location_id" UUID,
    "recorded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" UUID,
    "temperature_c" DOUBLE PRECISION,
    "pulse" INTEGER,
    "respiratory_rate" INTEGER,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "spo2" INTEGER,
    "weight_kg" DOUBLE PRECISION,
    "height_cm" DOUBLE PRECISION,
    "pain_score" INTEGER,

    CONSTRAINT "vital_signs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "triage_assessments" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "location_id" UUID,
    "vital_signs_id" UUID,
    "category" "TriageCategory" NOT NULL,
    "chief_complaint" TEXT,
    "notes" TEXT,
    "assessed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessed_by" UUID,

    CONSTRAINT "triage_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "location_routes_from_location_id_idx" ON "location_routes"("from_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "patients_mrn_key" ON "patients"("mrn");

-- CreateIndex
CREATE INDEX "patients_phone_digits_idx" ON "patients"("phone_digits");

-- CreateIndex
CREATE INDEX "patients_family_name_given_name_idx" ON "patients"("family_name", "given_name");

-- CreateIndex
CREATE UNIQUE INDEX "patient_identifier_types_code_key" ON "patient_identifier_types"("code");

-- CreateIndex
CREATE INDEX "patient_identifiers_type_id_value_idx" ON "patient_identifiers"("type_id", "value");

-- CreateIndex
CREATE UNIQUE INDEX "patient_identifiers_patient_id_type_id_key" ON "patient_identifiers"("patient_id", "type_id");

-- CreateIndex
CREATE INDEX "patient_contacts_patient_id_idx" ON "patient_contacts"("patient_id");

-- CreateIndex
CREATE INDEX "visits_patient_id_status_idx" ON "visits"("patient_id", "status");

-- CreateIndex
CREATE INDEX "visits_facility_id_status_idx" ON "visits"("facility_id", "status");

-- CreateIndex
CREATE INDEX "queue_entries_location_id_service_status_idx" ON "queue_entries"("location_id", "service", "status");

-- CreateIndex
CREATE INDEX "queue_entries_visit_id_idx" ON "queue_entries"("visit_id");

-- CreateIndex
CREATE INDEX "vital_signs_patient_id_recorded_at_idx" ON "vital_signs"("patient_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "triage_assessments_vital_signs_id_key" ON "triage_assessments"("vital_signs_id");

-- CreateIndex
CREATE INDEX "triage_assessments_visit_id_idx" ON "triage_assessments"("visit_id");

-- AddForeignKey
ALTER TABLE "location_routes" ADD CONSTRAINT "location_routes_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_routes" ADD CONSTRAINT "location_routes_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_identifiers" ADD CONSTRAINT "patient_identifiers_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_identifiers" ADD CONSTRAINT "patient_identifiers_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "patient_identifier_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_contacts" ADD CONSTRAINT "patient_contacts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_check_in_location_id_fkey" FOREIGN KEY ("check_in_location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "triage_assessments" ADD CONSTRAINT "triage_assessments_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "triage_assessments" ADD CONSTRAINT "triage_assessments_vital_signs_id_fkey" FOREIGN KEY ("vital_signs_id") REFERENCES "vital_signs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Trigram index over the full name
CREATE INDEX "patients_full_name_trgm_idx" ON "patients" USING gin ((lower("given_name" || ' ' || coalesce("middle_name", '') || ' ' || "family_name")) gin_trgm_ops);
