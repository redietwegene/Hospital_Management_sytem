-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('available', 'occupied', 'cleaning', 'maintenance');

-- CreateEnum
CREATE TYPE "MedicationOrderStatus" AS ENUM ('active', 'completed', 'discontinued', 'cancelled');

-- CreateEnum
CREATE TYPE "AdministrationStatus" AS ENUM ('scheduled', 'given', 'missed', 'refused');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('scheduled', 'checked_in', 'cancelled', 'no_show');

-- CreateEnum
CREATE TYPE "SurgeryStatus" AS ENUM ('scheduled', 'in_progress', 'recovery', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('day', 'night', 'on_call');

-- CreateEnum
CREATE TYPE "PayrollStatus" AS ENUM ('draft', 'paid');

-- CreateEnum
CREATE TYPE "AmbulanceStatus" AS ENUM ('available', 'dispatched', 'maintenance');

-- CreateEnum
CREATE TYPE "DispatchStatus" AS ENUM ('en_route', 'arrived', 'completed', 'cancelled');

-- AlterEnum
ALTER TYPE "VisitType" ADD VALUE 'inpatient';

-- CreateTable
CREATE TABLE "wards" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "wards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds" (
    "id" UUID NOT NULL,
    "ward_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'available',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admissions" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "bed_id" UUID,
    "admitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "admitted_by" UUID,
    "discharged_at" TIMESTAMPTZ,
    "discharged_by" UUID,
    "notes" TEXT,

    CONSTRAINT "admissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medications" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "generic_name" TEXT,
    "form" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "medications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_orders" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "dosage" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration_days" INTEGER,
    "instructions" TEXT,
    "status" "MedicationOrderStatus" NOT NULL DEFAULT 'active',
    "prescribed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prescribed_by" UUID,
    "stopped_at" TIMESTAMPTZ,
    "stopped_by" UUID,
    "stop_reason" TEXT,

    CONSTRAINT "medication_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_administrations" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "scheduled_time" TIMESTAMPTZ NOT NULL,
    "administered_at" TIMESTAMPTZ,
    "administered_by" UUID,
    "status" "AdministrationStatus" NOT NULL DEFAULT 'scheduled',
    "notes" TEXT,

    CONSTRAINT "medication_administrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_inventory" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "batch_number" TEXT NOT NULL,
    "expiry_date" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "medication_inventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_dispenses" (
    "id" UUID NOT NULL,
    "order_id" UUID,
    "patient_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "dispensed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispensed_by_id" UUID NOT NULL,
    "facility_id" UUID,

    CONSTRAINT "medication_dispenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "patient_id" UUID,
    "patient_name" TEXT,
    "patient_phone" TEXT,
    "facility_id" UUID NOT NULL,
    "provider_id" UUID,
    "specialty_id" UUID,
    "start_time" TIMESTAMPTZ NOT NULL,
    "end_time" TIMESTAMPTZ NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'scheduled',
    "reason" TEXT,
    "notes" TEXT,
    "visit_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "created_by" UUID,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operating_theatres" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "operating_theatres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surgery_records" (
    "id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "theatre_id" UUID NOT NULL,
    "primary_surgeon_id" UUID,
    "anesthesiologist_id" UUID,
    "status" "SurgeryStatus" NOT NULL DEFAULT 'scheduled',
    "scheduled_time" TIMESTAMPTZ NOT NULL,
    "start_time" TIMESTAMPTZ,
    "end_time" TIMESTAMPTZ,
    "pre_op_diagnosis" TEXT,
    "post_op_diagnosis" TEXT,
    "operation_performed" TEXT,
    "surgeon_notes" TEXT,
    "anesthesia_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "surgery_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_rosters" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "ward_id" UUID,
    "shift_type" "ShiftType" NOT NULL DEFAULT 'day',
    "start_time" TIMESTAMPTZ NOT NULL,
    "end_time" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "shift_rosters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "base_salary_minor" INTEGER NOT NULL,
    "shift_bonus_minor" INTEGER NOT NULL DEFAULT 0,
    "total_amount_minor" INTEGER NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payroll_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambulances" (
    "id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "vehicle_number" TEXT NOT NULL,
    "model" TEXT,
    "status" "AmbulanceStatus" NOT NULL DEFAULT 'available',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ambulances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambulance_dispatches" (
    "id" UUID NOT NULL,
    "ambulance_id" UUID NOT NULL,
    "driver_id" UUID,
    "pickup_location" TEXT NOT NULL,
    "patient_name" TEXT,
    "emergency_details" TEXT,
    "status" "DispatchStatus" NOT NULL DEFAULT 'en_route',
    "dispatch_time" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arrival_time" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "ambulance_dispatches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "beds_ward_id_code_key" ON "beds"("ward_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "admissions_visit_id_key" ON "admissions"("visit_id");

-- CreateIndex
CREATE INDEX "admissions_patient_id_discharged_at_idx" ON "admissions"("patient_id", "discharged_at");

-- CreateIndex
CREATE UNIQUE INDEX "medications_code_key" ON "medications"("code");

-- CreateIndex
CREATE INDEX "medication_orders_patient_id_status_idx" ON "medication_orders"("patient_id", "status");

-- CreateIndex
CREATE INDEX "medication_orders_visit_id_idx" ON "medication_orders"("visit_id");

-- CreateIndex
CREATE INDEX "medication_administrations_order_id_scheduled_time_idx" ON "medication_administrations"("order_id", "scheduled_time");

-- CreateIndex
CREATE UNIQUE INDEX "medication_inventory_facility_id_medication_id_batch_number_key" ON "medication_inventory"("facility_id", "medication_id", "batch_number");

-- CreateIndex
CREATE INDEX "medication_dispenses_patient_id_idx" ON "medication_dispenses"("patient_id");

-- CreateIndex
CREATE INDEX "medication_dispenses_order_id_idx" ON "medication_dispenses"("order_id");

-- CreateIndex
CREATE INDEX "medication_dispenses_facility_id_dispensed_at_idx" ON "medication_dispenses"("facility_id", "dispensed_at");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_visit_id_key" ON "appointments"("visit_id");

-- CreateIndex
CREATE INDEX "appointments_facility_id_start_time_idx" ON "appointments"("facility_id", "start_time");

-- CreateIndex
CREATE INDEX "appointments_patient_id_idx" ON "appointments"("patient_id");

-- CreateIndex
CREATE INDEX "appointments_provider_id_idx" ON "appointments"("provider_id");

-- CreateIndex
CREATE INDEX "surgery_records_theatre_id_scheduled_time_idx" ON "surgery_records"("theatre_id", "scheduled_time");

-- CreateIndex
CREATE INDEX "surgery_records_patient_id_idx" ON "surgery_records"("patient_id");

-- CreateIndex
CREATE INDEX "shift_rosters_facility_id_start_time_idx" ON "shift_rosters"("facility_id", "start_time");

-- CreateIndex
CREATE INDEX "payroll_records_user_id_period_start_idx" ON "payroll_records"("user_id", "period_start");

-- CreateIndex
CREATE INDEX "ambulance_dispatches_status_idx" ON "ambulance_dispatches"("status");

-- AddForeignKey
ALTER TABLE "wards" ADD CONSTRAINT "wards_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admissions" ADD CONSTRAINT "admissions_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_orders" ADD CONSTRAINT "medication_orders_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_orders" ADD CONSTRAINT "medication_orders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_orders" ADD CONSTRAINT "medication_orders_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_administrations" ADD CONSTRAINT "medication_administrations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "medication_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_inventory" ADD CONSTRAINT "medication_inventory_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_inventory" ADD CONSTRAINT "medication_inventory_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_dispenses" ADD CONSTRAINT "medication_dispenses_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "medication_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_dispenses" ADD CONSTRAINT "medication_dispenses_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_dispenses" ADD CONSTRAINT "medication_dispenses_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_dispenses" ADD CONSTRAINT "medication_dispenses_dispensed_by_id_fkey" FOREIGN KEY ("dispensed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_dispenses" ADD CONSTRAINT "medication_dispenses_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operating_theatres" ADD CONSTRAINT "operating_theatres_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgery_records" ADD CONSTRAINT "surgery_records_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgery_records" ADD CONSTRAINT "surgery_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgery_records" ADD CONSTRAINT "surgery_records_theatre_id_fkey" FOREIGN KEY ("theatre_id") REFERENCES "operating_theatres"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgery_records" ADD CONSTRAINT "surgery_records_primary_surgeon_id_fkey" FOREIGN KEY ("primary_surgeon_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "surgery_records" ADD CONSTRAINT "surgery_records_anesthesiologist_id_fkey" FOREIGN KEY ("anesthesiologist_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_rosters" ADD CONSTRAINT "shift_rosters_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_rosters" ADD CONSTRAINT "shift_rosters_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_rosters" ADD CONSTRAINT "shift_rosters_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "wards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulances" ADD CONSTRAINT "ambulances_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulance_dispatches" ADD CONSTRAINT "ambulance_dispatches_ambulance_id_fkey" FOREIGN KEY ("ambulance_id") REFERENCES "ambulances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulance_dispatches" ADD CONSTRAINT "ambulance_dispatches_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
