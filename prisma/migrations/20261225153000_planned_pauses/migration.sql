BEGIN;

CREATE TABLE "HabitPause" (
  "id" UUID NOT NULL,
  "habitId" UUID NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  CONSTRAINT "HabitPause_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HabitPause_valid_dates" CHECK (
    "startDate" >= DATE '0001-01-01' AND "endDate" <= DATE '9999-12-31'
    AND "startDate" <= "endDate"
  ),
  CONSTRAINT "HabitPause_habitId_fkey" FOREIGN KEY ("habitId")
    REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "HabitPause_habitId_startDate_key" ON "HabitPause"("habitId", "startDate");

COMMIT;
