BEGIN;

ALTER TABLE "Habit" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_nonnegative_revision" CHECK ("revision" >= 0);

COMMIT;
