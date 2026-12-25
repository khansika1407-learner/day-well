BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TrackingType" AS ENUM ('CHECKOFF', 'QUANTITY');

-- CreateEnum
CREATE TYPE "HabitCategory" AS ENUM ('WELLBEING', 'LEARNING', 'MOVEMENT', 'MINDFULNESS', 'WORK', 'PERSONAL');

-- CreateEnum
CREATE TYPE "HabitPeriod" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING', 'NIGHT');

-- CreateEnum
CREATE TYPE "HabitIcon" AS ENUM ('LEAF', 'WATER', 'FOCUS', 'MOVE', 'READ', 'JOURNAL', 'SKINCARE', 'EXERCISE', 'SLEEP', 'MEALS', 'MUSIC', 'SELFCARE');

-- CreateEnum
CREATE TYPE "HabitTone" AS ENUM ('BLUE', 'PURPLE', 'ORANGE', 'AMBER', 'PINK');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "timeZone" VARCHAR(100) NOT NULL DEFAULT 'UTC',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Habit" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(200) NOT NULL DEFAULT '',
    "category" "HabitCategory" NOT NULL DEFAULT 'WELLBEING',
    "period" "HabitPeriod" NOT NULL DEFAULT 'MORNING',
    "icon" "HabitIcon" NOT NULL DEFAULT 'LEAF',
    "tone" "HabitTone" NOT NULL DEFAULT 'BLUE',
    "tracking" "TrackingType" NOT NULL DEFAULT 'CHECKOFF',
    "unit" VARCHAR(20),
    "target" DOUBLE PRECISION,
    "busyDayTarget" DOUBLE PRECISION,
    "weekdays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6, 0]::INTEGER[],
    "startDate" DATE NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Habit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HabitScheduleChange" (
    "id" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "weekdays" INTEGER[],

    CONSTRAINT "HabitScheduleChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HabitTargetChange" (
    "id" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "busyDayTarget" DOUBLE PRECISION,

    CONSTRAINT "HabitTargetChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HabitActivityChange" (
    "id" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "active" BOOLEAN NOT NULL,

    CONSTRAINT "HabitActivityChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "tracking" "TrackingType" NOT NULL,
    "amount" DOUBLE PRECISION,
    "unit" VARCHAR(20),
    "target" DOUBLE PRECISION,
    "busyDayTarget" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Habit_userId_archived_idx" ON "Habit"("userId", "archived");

-- CreateIndex
CREATE UNIQUE INDEX "Habit_id_userId_tracking_key" ON "Habit"("id", "userId", "tracking");

-- CreateIndex
CREATE UNIQUE INDEX "HabitScheduleChange_habitId_effectiveDate_key" ON "HabitScheduleChange"("habitId", "effectiveDate");

-- CreateIndex
CREATE UNIQUE INDEX "HabitTargetChange_habitId_effectiveDate_key" ON "HabitTargetChange"("habitId", "effectiveDate");

-- CreateIndex
CREATE UNIQUE INDEX "HabitActivityChange_habitId_effectiveDate_key" ON "HabitActivityChange"("habitId", "effectiveDate");

-- CreateIndex
CREATE INDEX "CheckIn_userId_date_idx" ON "CheckIn"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "CheckIn_habitId_date_key" ON "CheckIn"("habitId", "date");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitScheduleChange" ADD CONSTRAINT "HabitScheduleChange_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitTargetChange" ADD CONSTRAINT "HabitTargetChange_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitActivityChange" ADD CONSTRAINT "HabitActivityChange_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_habitId_userId_tracking_fkey" FOREIGN KEY ("habitId", "userId", "tracking") REFERENCES "Habit"("id", "userId", "tracking") ON DELETE CASCADE ON UPDATE RESTRICT;

COMMIT;
