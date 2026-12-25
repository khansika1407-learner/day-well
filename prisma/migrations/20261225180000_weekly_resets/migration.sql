BEGIN;

CREATE TABLE "WeeklyReset" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "weekStart" DATE NOT NULL,
  "from" DATE NOT NULL,
  "through" DATE NOT NULL,
  "note" VARCHAR(1000) NOT NULL DEFAULT '',
  "adjustment" JSONB,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "WeeklyReset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WeeklyReset_calendar" CHECK (
    "weekStart" >= DATE '0001-01-01' AND "through" <= DATE '9999-12-31'
    AND EXTRACT(ISODOW FROM "weekStart") = 1
    AND "through" >= "weekStart" AND "through" <= "weekStart" + 6
    AND "from" = "through" - 6 AND "revision" >= 0
  ),
  CONSTRAINT "WeeklyReset_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WeeklyReset_userId_weekStart_key" ON "WeeklyReset"("userId", "weekStart");

COMMIT;
