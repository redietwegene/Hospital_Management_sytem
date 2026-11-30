-- AlterTable
ALTER TABLE "facilities" ALTER COLUMN "calendar" SET DEFAULT 'gregory';


-- Use Intl calendar identifiers
UPDATE "facilities" SET "calendar" = 'gregory' WHERE "calendar" = 'gregorian';
