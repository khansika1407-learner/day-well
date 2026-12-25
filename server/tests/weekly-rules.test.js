import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildHabitEdit } from '../../src/utils/habitProgress.js'
import { everyDay, getHabitSchedule } from '../../src/utils/schedules.js'
import { getWeeklyProgress } from '../../src/utils/weeklyProgress.js'
import { endHabitPause, planHabitPause, validatePauseHistory } from '../../src/utils/pauses.js'
import { isHabitScheduled } from '../../src/utils/schedules.js'

const habit = {
  id: 'flexible', name: 'Exercise', tracking: 'checkoff', archived: false,
  startDate: '2026-12-21', weekdays: everyDay, weeklyTarget: 3,
}

test('a short first week is capped by available dates, then the next full week restores the goal', () => {
  const createdSunday = { ...habit, startDate: '2026-12-27' }
  const current = getWeeklyProgress([createdSunday], [{ habitId: habit.id, date: '2026-12-27' }], '2026-12-21', '2026-12-27')
  assert.equal(current.rows[0].weekly.target, 1)
  assert.equal(current.rows[0].weekly.met, true)
  assert.equal(current.summary.expected, 0)
  assert.equal(getWeeklyProgress([createdSunday], [], '2026-12-28', '2026-12-28').rows[0].weekly.target, 3)
})

test('weekly edits, cancellation, and a pending weekday edit preserve the current week', () => {
  const original = {
    ...habit, weeklyTarget: null,
    scheduleChanges: [{ effectiveDate: '2026-12-26', weekdays: [6] }],
  }
  const weekly = buildHabitEdit(original, { weekdays: everyDay, weeklyTarget: 3 }, '2026-12-25', true)
  assert.equal(getHabitSchedule(weekly, '2026-12-26').weeklyTarget, null)
  assert.deepEqual(getHabitSchedule(weekly, '2026-12-26').weekdays, [6])
  assert.equal(getHabitSchedule(weekly, '2026-12-28').weeklyTarget, 3)
  const cancelled = buildHabitEdit(weekly, { weekdays: [1, 3], weeklyTarget: null }, '2026-12-27', true)
  assert.deepEqual(getHabitSchedule(cancelled, '2026-12-27').weekdays, [6])
  assert.deepEqual(getHabitSchedule(cancelled, '2026-12-28'), { weekdays: [1, 3], weeklyTarget: null })
  const mondayEdit = buildHabitEdit(habit, { weekdays: everyDay, weeklyTarget: 5 }, '2026-12-28', true)
  assert.equal(getHabitSchedule(mondayEdit, '2026-12-28').weeklyTarget, 3)
  assert.equal(getHabitSchedule(mondayEdit, '2027-01-04').weeklyTarget, 5)
  const sunday = { ...habit, startDate: '2026-12-27', weeklyTarget: null }
  const pending = buildHabitEdit(sunday, { weekdays: everyDay, weeklyTarget: 3 }, '2026-12-27', false)
  const replacement = buildHabitEdit(pending, { weekdays: [1, 3], weeklyTarget: null }, '2026-12-27', false)
  assert.deepEqual(getHabitSchedule(replacement, '2026-12-27').weekdays, everyDay)
  assert.deepEqual(getHabitSchedule(replacement, '2026-12-28').weekdays, [1, 3])
})

test('weekly quantity goals count completed dates once and retain busy/partial results separately', () => {
  const quantity = { ...habit, tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 }
  const records = [
    { habitId: habit.id, date: '2026-12-21', amount: 100, target: 20, busyDayTarget: 5 },
    { habitId: habit.id, date: '2026-12-22', amount: 8, target: 20, busyDayTarget: 5 },
    { habitId: habit.id, date: '2026-12-23', amount: 2, target: 20, busyDayTarget: 5 },
  ]
  const week = getWeeklyProgress([quantity], records, '2026-12-21', '2026-12-25')
  assert.equal(week.rows[0].weekly.completed, 1)
  assert.equal(week.rows[0].weekly.busyDay, 1)
  assert.equal(week.rows[0].weekly.partial, 1)
  assert.equal(week.rows[0].weekly.remaining, 2)
  assert.equal(week.summary.completed, 0)
  assert.equal(week.summary.unrecorded, 0)
})

test('archive gaps exclude unavailable days without erasing retained weekly records', () => {
  const archived = {
    ...habit, archived: true,
    activeChanges: [{ effectiveDate: '2026-12-23', active: false }],
  }
  const week = getWeeklyProgress([archived], [{ habitId: habit.id, date: '2026-12-21' }], '2026-12-21', '2026-12-27')
  assert.equal(week.rows[0].weekly.target, 2)
  assert.equal(week.rows[0].weekly.completed, 1)
  assert.equal(week.rows[0].weekly.met, false)
  assert.equal(week.rows[0].days[2].available, false)
})

test('daily pauses keep today intact and early resumption retains already paused dates', () => {
  const daily = { ...habit, weeklyTarget: null }
  assert.throws(() => planHabitPause(daily, { startDate: '2026-12-25', endDate: '2026-12-27' }, '2026-12-25'), /Today and past dates/)
  const paused = planHabitPause(daily, { startDate: '2026-12-26', endDate: '2026-12-29' }, '2026-12-25')
  assert.equal(isHabitScheduled(paused, '2026-12-25'), true)
  assert.equal(isHabitScheduled(paused, '2026-12-26'), false)
  const resumed = endHabitPause(paused, '2026-12-26', '2026-12-27')
  assert.deepEqual(resumed.pauses, [{ startDate: '2026-12-26', endDate: '2026-12-27' }])
  assert.equal(isHabitScheduled(resumed, '2026-12-27'), false)
  assert.equal(isHabitScheduled(resumed, '2026-12-28'), true)
  assert.throws(() => endHabitPause(resumed, '2026-12-26', '2026-12-28'), /cannot be shortened/)
})

test('weekly pauses cover full weeks and are neither a successful nor failed goal', () => {
  assert.throws(() => planHabitPause(habit, { startDate: '2026-12-28', endDate: '2026-12-30' }, '2026-12-25'), /complete Monday-to-Sunday/)
  const paused = planHabitPause(habit, { startDate: '2026-12-28', endDate: '2027-01-10' }, '2026-12-25')
  const resumed = endHabitPause(paused, '2026-12-28', '2026-12-30')
  assert.equal(resumed.pauses[0].endDate, '2027-01-03')
  const week = getWeeklyProgress([resumed], [], '2026-12-28', '2027-01-05')
  assert.equal(week.rows[0].weekly.paused, true)
  assert.equal(week.rows[0].weekly.met, false)
  assert.equal(week.summary.expected, 0)
  assert.equal(getWeeklyProgress([resumed], [], '2027-01-04', '2027-01-05').rows[0].weekly.target, 3)
})

test('overlapping pauses and partial-week schedule conversions cannot corrupt pause history', () => {
  const daily = planHabitPause({ ...habit, weeklyTarget: null }, { startDate: '2026-12-26', endDate: '2026-12-30' }, '2026-12-25')
  assert.throws(() => planHabitPause(daily, { startDate: '2026-12-30', endDate: '2027-01-01' }, '2026-12-25'), /non-overlapping/)
  const weekly = buildHabitEdit(daily, { weeklyTarget: 3, weekdays: everyDay }, '2026-12-25', false)
  assert.match(validatePauseHistory(weekly), /complete Monday-to-Sunday/)
  const cancelled = endHabitPause(daily, '2026-12-26', '2026-12-25')
  assert.deepEqual(cancelled.pauses, [])
})

test('retained check-ins on paused dates remain visible without counting as successes', () => {
  const paused = { ...habit, weeklyTarget: null, pauses: [{ startDate: '2026-12-24', endDate: '2026-12-25' }] }
  const week = getWeeklyProgress([paused], [{ habitId: habit.id, date: '2026-12-24' }], '2026-12-21', '2026-12-25')
  assert.equal(week.rows[0].days[3].available, true)
  assert.equal(week.rows[0].days[3].progress.completed, true)
  assert.equal(week.summary.completed, 0)
  assert.equal(week.summary.expected, 3)
})
