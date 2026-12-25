BEGIN;

CREATE FUNCTION valid_weekdays(days INTEGER[]) RETURNS BOOLEAN
LANGUAGE SQL IMMUTABLE STRICT AS $$
  SELECT array_ndims(days) = 1
    AND cardinality(days) BETWEEN 1 AND 7
    AND days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
    AND cardinality(days) = (SELECT COUNT(DISTINCT day) FROM unnest(days) AS day);
$$;

ALTER TABLE "User"
  ADD CONSTRAINT "User_normalized_email" CHECK (
    "email" = lower(btrim("email")) AND char_length("email") > 0
  ),
  ADD CONSTRAINT "User_password_hash_required" CHECK (char_length(btrim("passwordHash")) > 0),
  ADD CONSTRAINT "User_time_zone_required" CHECK (char_length(btrim("timeZone")) > 0);

ALTER TABLE "Session"
  ADD CONSTRAINT "Session_token_hash_format" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "Session_valid_expiry" CHECK ("expiresAt" > "createdAt"),
  ADD CONSTRAINT "Session_valid_revocation" CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt");

ALTER TABLE "Habit" ALTER COLUMN "weekdays" SET NOT NULL;
ALTER TABLE "HabitScheduleChange" ALTER COLUMN "weekdays" SET NOT NULL;

ALTER TABLE "Habit"
  ADD CONSTRAINT "Habit_name_required" CHECK (char_length(btrim("name")) > 0),
  ADD CONSTRAINT "Habit_valid_weekdays" CHECK (valid_weekdays("weekdays")),
  ADD CONSTRAINT "Habit_valid_tracking" CHECK (
    ("tracking" = 'CHECKOFF' AND "unit" IS NULL AND "target" IS NULL AND "busyDayTarget" IS NULL)
    OR
    ("tracking" = 'QUANTITY'
      AND "unit" IS NOT NULL AND char_length(btrim("unit")) > 0
      AND "target" IS NOT NULL AND "target" > 0 AND "target" < 'Infinity'::DOUBLE PRECISION
      AND ("busyDayTarget" IS NULL OR ("busyDayTarget" > 0 AND "busyDayTarget" < "target")))
  );

ALTER TABLE "HabitScheduleChange"
  ADD CONSTRAINT "HabitScheduleChange_valid_weekdays" CHECK (valid_weekdays("weekdays"));

ALTER TABLE "HabitTargetChange"
  ADD CONSTRAINT "HabitTargetChange_valid_targets" CHECK (
    "target" > 0 AND "target" < 'Infinity'::DOUBLE PRECISION
    AND ("busyDayTarget" IS NULL OR ("busyDayTarget" > 0 AND "busyDayTarget" < "target"))
  );

ALTER TABLE "CheckIn"
  ADD CONSTRAINT "CheckIn_valid_progress" CHECK (
    ("tracking" = 'CHECKOFF' AND "amount" IS NULL AND "unit" IS NULL AND "target" IS NULL AND "busyDayTarget" IS NULL)
    OR
    ("tracking" = 'QUANTITY'
      AND "amount" IS NOT NULL AND "amount" > 0 AND "amount" < 'Infinity'::DOUBLE PRECISION
      AND "unit" IS NOT NULL AND char_length(btrim("unit")) > 0
      AND "target" IS NOT NULL AND "target" > 0 AND "target" < 'Infinity'::DOUBLE PRECISION
      AND ("busyDayTarget" IS NULL OR ("busyDayTarget" > 0 AND "busyDayTarget" < "target")))
  );

CREATE FUNCTION protect_habit_unit() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."unit" IS DISTINCT FROM OLD."unit"
    AND EXISTS (SELECT 1 FROM "CheckIn" WHERE "habitId" = OLD."id") THEN
    RAISE EXCEPTION 'A habit with check-ins must keep its unit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Habit_protect_unit" BEFORE UPDATE OF "unit" ON "Habit"
FOR EACH ROW EXECUTE FUNCTION protect_habit_unit();

CREATE FUNCTION protect_checkin_snapshot() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  habit_unit VARCHAR(20);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."habitId" IS DISTINCT FROM OLD."habitId"
      OR NEW."userId" IS DISTINCT FROM OLD."userId"
      OR NEW."date" IS DISTINCT FROM OLD."date"
      OR NEW."tracking" IS DISTINCT FROM OLD."tracking"
      OR NEW."unit" IS DISTINCT FROM OLD."unit"
      OR NEW."target" IS DISTINCT FROM OLD."target"
      OR NEW."busyDayTarget" IS DISTINCT FROM OLD."busyDayTarget" THEN
      RAISE EXCEPTION 'Check-in identity and target snapshots cannot be changed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW."tracking" = 'QUANTITY' THEN
    SELECT "unit" INTO habit_unit FROM "Habit" WHERE "id" = NEW."habitId" FOR SHARE;
    IF NEW."unit" IS DISTINCT FROM habit_unit THEN
      RAISE EXCEPTION 'The check-in unit must match its habit' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "CheckIn_protect_snapshot" BEFORE INSERT OR UPDATE ON "CheckIn"
FOR EACH ROW EXECUTE FUNCTION protect_checkin_snapshot();

COMMIT;
