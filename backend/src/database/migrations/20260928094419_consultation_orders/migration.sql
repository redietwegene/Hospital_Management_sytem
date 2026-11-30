-- CreateEnum
CREATE TYPE "DiagnosisCertainty" AS ENUM ('provisional', 'confirmed');

-- CreateEnum
CREATE TYPE "OrderCategory" AS ENUM ('laboratory', 'imaging');

-- CreateEnum
CREATE TYPE "OrderPriority" AS ENUM ('routine', 'urgent');

-- CreateEnum
CREATE TYPE "OrderItemStatus" AS ENUM ('ordered', 'collected', 'resulted', 'verified', 'cancelled');

-- AlterTable
ALTER TABLE "charges" ADD COLUMN     "order_item_id" UUID;

-- CreateTable
CREATE TABLE "clinical_notes" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "location_id" UUID,
    "subjective" TEXT,
    "objective" TEXT,
    "assessment" TEXT,
    "plan" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "clinical_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnosis_codes" (
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "system" TEXT NOT NULL DEFAULT 'ICD-10',
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "diagnosis_codes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "diagnoses" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "certainty" "DiagnosisCertainty" NOT NULL DEFAULT 'provisional',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "diagnosed_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ,
    "removed_by" UUID,

    CONSTRAINT "diagnoses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orderable_tests" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "OrderCategory" NOT NULL,
    "specimen" TEXT,
    "modality" TEXT,
    "parameters" JSONB NOT NULL DEFAULT '[]',
    "billable_service_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "orderable_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_orders" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "ordered_by_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "priority" "OrderPriority" NOT NULL DEFAULT 'routine',
    "clinical_note" TEXT,
    "returned_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "test_id" UUID NOT NULL,
    "category" "OrderCategory" NOT NULL,
    "status" "OrderItemStatus" NOT NULL DEFAULT 'ordered',
    "perform_location_id" UUID NOT NULL,
    "queue_entry_id" UUID,
    "results" JSONB,
    "flags" JSONB,
    "result_comment" TEXT,
    "findings" TEXT,
    "impression" TEXT,
    "collected_at" TIMESTAMPTZ,
    "collected_by" UUID,
    "resulted_at" TIMESTAMPTZ,
    "resulted_by" UUID,
    "verified_at" TIMESTAMPTZ,
    "verified_by" UUID,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clinical_notes_patient_id_idx" ON "clinical_notes"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_notes_visit_id_author_id_key" ON "clinical_notes"("visit_id", "author_id");

-- CreateIndex
CREATE INDEX "diagnosis_codes_title_trgm_idx" ON "diagnosis_codes" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "diagnoses_visit_id_idx" ON "diagnoses"("visit_id");

-- CreateIndex
CREATE INDEX "diagnoses_patient_id_idx" ON "diagnoses"("patient_id");

-- CreateIndex
CREATE INDEX "diagnoses_code_idx" ON "diagnoses"("code");

-- CreateIndex
CREATE UNIQUE INDEX "orderable_tests_billable_service_id_key" ON "orderable_tests"("billable_service_id");

-- CreateIndex
CREATE UNIQUE INDEX "orderable_tests_facility_id_code_key" ON "orderable_tests"("facility_id", "code");

-- CreateIndex
CREATE INDEX "clinical_orders_visit_id_idx" ON "clinical_orders"("visit_id");

-- CreateIndex
CREATE INDEX "order_items_perform_location_id_status_idx" ON "order_items"("perform_location_id", "status");

-- CreateIndex
CREATE INDEX "order_items_visit_id_idx" ON "order_items"("visit_id");

-- CreateIndex
CREATE INDEX "order_items_queue_entry_id_idx" ON "order_items"("queue_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "charges_order_item_id_key" ON "charges"("order_item_id");

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_code_fkey" FOREIGN KEY ("code") REFERENCES "diagnosis_codes"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderable_tests" ADD CONSTRAINT "orderable_tests_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orderable_tests" ADD CONSTRAINT "orderable_tests_billable_service_id_fkey" FOREIGN KEY ("billable_service_id") REFERENCES "billable_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_orders" ADD CONSTRAINT "clinical_orders_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "clinical_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "orderable_tests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

