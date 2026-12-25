BEGIN;

ALTER TABLE "Habit" ADD COLUMN "weeklyTarget" INTEGER;
ALTER TABLE "HabitScheduleChange" ADD COLUMN "weeklyTarget" INTEGER;

ALTER TABLE "Habit" ADD CONSTRAINT "Habit_valid_weekly_target" CHECK (
  "weeklyTarget" IS NULL
  OR ("weeklyTarget" BETWEEN 1 AND 7 AND cardinality("weekdays") = 7)
);

ALTER TABLE "HabitScheduleChange" ADD CONSTRAINT "HabitScheduleChange_valid_weekly_target" CHECK (
  "weeklyTarget" IS NULL
  OR ("weeklyTarget" BETWEEN 1 AND 7 AND cardinality("weekdays") = 7
    AND EXTRACT(ISODOW FROM "effectiveDate") = 1)
);

COMMIT;
