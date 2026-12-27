-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "feeYearReminded" INTEGER,
ADD COLUMN     "feeYearStartedAt" TIMESTAMP(3);

-- Until now the fee year followed the calendar year by itself (a stored year only counted while it was ahead).
-- From now on the fee year is what is stored: write down the year every club is in at this moment.
UPDATE "Club"
SET "feeYear" = GREATEST(COALESCE("feeYear", 0), EXTRACT(YEAR FROM (now() AT TIME ZONE 'Europe/Vienna'))::int);

-- A year that was started early by hand can still be taken back. So can the change of the year that happened
-- by itself, if this runs in January: the board may still have payments of the old year to book.
UPDATE "Club"
SET "feeYearStartedAt" = now()
WHERE "feeYear" > EXTRACT(YEAR FROM (now() AT TIME ZONE 'Europe/Vienna'))::int
   OR EXTRACT(MONTH FROM (now() AT TIME ZONE 'Europe/Vienna')) = 1;
