-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('cash', 'insurance', 'credit', 'free');

-- CreateEnum
CREATE TYPE "BillableCategory" AS ENUM ('registration', 'consultation', 'laboratory', 'imaging', 'procedure', 'medicine', 'bed', 'other');

-- CreateEnum
CREATE TYPE "ChargeStatus" AS ENUM ('unpaid', 'paid', 'waived', 'cancelled');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'mobile_money', 'card', 'bank_transfer', 'other');

-- AlterTable
ALTER TABLE "queue_entries" ADD COLUMN     "awaiting_payment" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "visits" ADD COLUMN     "payment_mode" "PaymentMode" NOT NULL DEFAULT 'cash';

-- CreateTable
CREATE TABLE "billable_services" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "BillableCategory" NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "billable_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charge_rules" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "service" "LocationService" NOT NULL,
    "location_id" UUID,
    "billable_service_id" UUID NOT NULL,
    "pay_before" BOOLEAN NOT NULL DEFAULT true,
    "once_per_visit" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charge_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charges" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "billable_service_id" UUID,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price_minor" INTEGER NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "ChargeStatus" NOT NULL DEFAULT 'unpaid',
    "queue_entry_id" UUID,
    "payment_id" UUID,
    "waived_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "settled_at" TIMESTAMPTZ,
    "settled_by" UUID,

    CONSTRAINT "charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "receipt_number" TEXT NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "tendered_minor" INTEGER,
    "received_by" UUID,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location_id" UUID,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "billable_services_facility_id_code_key" ON "billable_services"("facility_id", "code");

-- CreateIndex
CREATE INDEX "charge_rules_facility_id_service_idx" ON "charge_rules"("facility_id", "service");

-- CreateIndex
CREATE INDEX "charges_visit_id_status_idx" ON "charges"("visit_id", "status");

-- CreateIndex
CREATE INDEX "charges_status_created_at_idx" ON "charges"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_receipt_number_key" ON "payments"("receipt_number");

-- CreateIndex
CREATE INDEX "payments_received_at_idx" ON "payments"("received_at");

-- AddForeignKey
ALTER TABLE "billable_services" ADD CONSTRAINT "billable_services_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charge_rules" ADD CONSTRAINT "charge_rules_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charge_rules" ADD CONSTRAINT "charge_rules_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charge_rules" ADD CONSTRAINT "charge_rules_billable_service_id_fkey" FOREIGN KEY ("billable_service_id") REFERENCES "billable_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_billable_service_id_fkey" FOREIGN KEY ("billable_service_id") REFERENCES "billable_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_queue_entry_id_fkey" FOREIGN KEY ("queue_entry_id") REFERENCES "queue_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

