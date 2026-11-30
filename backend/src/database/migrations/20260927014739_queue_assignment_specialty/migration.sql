-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "specialty_id" UUID;

-- AlterTable
ALTER TABLE "queue_entries" ADD COLUMN     "assigned_to_id" UUID,
ADD COLUMN     "specialty_id" UUID;

-- CreateIndex
CREATE INDEX "queue_entries_assigned_to_id_status_idx" ON "queue_entries"("assigned_to_id", "status");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

