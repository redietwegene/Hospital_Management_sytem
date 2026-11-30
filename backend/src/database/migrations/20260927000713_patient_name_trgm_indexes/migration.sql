-- CreateIndex
CREATE INDEX "patients_given_name_trgm_idx" ON "patients" USING GIN ("given_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "patients_family_name_trgm_idx" ON "patients" USING GIN ("family_name" gin_trgm_ops);

