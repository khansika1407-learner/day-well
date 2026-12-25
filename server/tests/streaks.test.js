import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getHabitStreaks, getStreaks } from '../../src/utils/streaks.js'
import { everyDay } from '../../src/utils/schedules.js'

const habit = { id: 'walk', name: 'Walk', archived: false, tracking: 'checkoff', startDate: '2026-12-18', weekdays: everyDay }
const records = (...dates) => dates.map((date) => ({ habitId: habit.id, date }))

test('daily streaks skip unscheduled, paused, and archived dates even when retained records exist', () => {
  const scheduled = { ...habit, weekdays: [1, 3, 5],
    pauses: [{ startDate: '2026-12-23', endDate: '2026-12-23' }],
    activeChanges: [{ effectiveDate: '2026-12-21', active: false }, { effectiveDate: '2026-12-22', active: true }],
  }
  const entries = records('2026-12-18', '2026-12-21', '2026-12-23', '2026-12-25')
  const result = getHabitStreaks(scheduled, entries, '2026-12-28')
  assert.deepEqual(result.current, { count: 2, unit: 'days' })
  assert.equal(result.longest.days, 2)
  assert.equal(getHabitStreaks(scheduled, entries, '2026-12-29').current.count, 0)
  assert.equal(getHabitStreaks({ ...scheduled, archived: true,
    activeChanges: [...scheduled.activeChanges, { effectiveDate: '2026-12-26', active: false }],
  }, entries, '2027-01-08').current.count, 2)
})

test('quantity streaks use immutable full-target snapshots, not busy-day or partial credit', () => {
  const quantity = { ...habit, startDate: '2026-12-21', tracking: 'quantity', unit: 'pages', target: 200, busyDayTarget: 50 }
  const entries = [
    { date: '2026-12-21', amount: 10, target: 10 },
    { date: '2026-12-22', amount: 5, target: 20 },
    { date: '2026-12-23', amount: 1, target: 20 },
    { date: '2026-12-24', amount: 20, target: 20 },
  ].map((entry) => ({ habitId: habit.id, unit: 'pages', busyDayTarget: 5, ...entry }))
  assert.equal(getHabitStreaks(quantity, entries, '2026-12-25').current.count, 1)
  assert.equal(getHabitStreaks(quantity, entries, '2026-12-26').current.count, 0)
  const corrected = entries.map((entry) => ({ ...entry, amount: entry.target }))
  assert.equal(getHabitStreaks(quantity, corrected, '2026-12-25').current.count, 4)
  assert.equal(getHabitStreaks(quantity, entries, '2026-12-25').longest.days, 1)
})

test('weekly streaks cap the first short week and keep an unfinished current week open', () => {
  const weekly = { ...habit, startDate: '2026-12-20', weeklyTarget: 3 }
  const entries = records('2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25')
  assert.deepEqual(getHabitStreaks(weekly, entries, '2026-12-25').current, { count: 2, unit: 'weeks' })
  assert.equal(getHabitStreaks(weekly, entries.slice(0, 3), '2026-12-27').current.count, 1)
  assert.equal(getHabitStreaks(weekly, entries.slice(0, 3), '2026-12-28').current.count, 0)
  const future = getHabitStreaks(weekly, entries, '2026-12-19')
  assert.equal(future.current.count, 0)
  assert.equal(future.hasOpportunities, false)
})

test('fully paused and archived weeks neither grow nor break weekly streaks', () => {
  const weekly = { ...habit, startDate: '2026-12-14', weeklyTarget: 3,
    pauses: [{ startDate: '2026-12-21', endDate: '2026-12-27' }],
  }
  const entries = records('2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-28', '2026-12-29', '2026-12-30')
  assert.equal(getHabitStreaks(weekly, entries, '2027-01-01').current.count, 2)
  const archived = { ...weekly, pauses: [], activeChanges: [
    { effectiveDate: '2026-12-21', active: false }, { effectiveDate: '2026-12-28', active: true },
  ] }
  assert.equal(getHabitStreaks(archived, entries, '2027-01-01').current.count, 2)
  assert.equal(getHabitStreaks(weekly, entries.filter((entry) => entry.date !== '2026-12-18'), '2027-01-01').longest.weeks, 1)
})

test('day/week conversions reset the current run while retaining separate historical bests', () => {
  const mixed = { ...habit, scheduleChanges: [
    { effectiveDate: '2026-12-21', weekdays: everyDay, weeklyTarget: 3 },
    { effectiveDate: '2027-01-04', weekdays: everyDay },
    { effectiveDate: '2027-01-05', weekdays: [2, 4] },
    { effectiveDate: '2027-01-11', weekdays: everyDay, weeklyTarget: 3 },
  ] }
  const entries = records('2026-12-18', '2026-12-19', '2026-12-20',
    '2026-12-21', '2026-12-23', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2027-01-04', '2027-01-05')
  const daily = getHabitStreaks(mixed, entries, '2027-01-06')
  assert.deepEqual(daily.current, { count: 2, unit: 'days' })
  assert.deepEqual(daily.longest, { days: 3, weeks: 2 })
  assert.deepEqual(daily.seen, { days: true, weeks: true })
  assert.deepEqual(getHabitStreaks(mixed, entries, '2027-01-11').current, { count: 0, unit: 'weeks' })
})

test('changing a weekly goal preserves the weekly run but busy-day-only dates cannot meet it', () => {
  const weekly = { ...habit, startDate: '2026-12-14', weeklyTarget: 3,
    tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5,
    scheduleChanges: [{ effectiveDate: '2026-12-21', weekdays: everyDay, weeklyTarget: 2 }],
  }
  const entries = records('2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-22')
    .map((entry) => ({ ...entry, unit: 'pages', target: 20, busyDayTarget: 5, amount: entry.date === '2026-12-22' ? 8 : 20 }))
  assert.equal(getHabitStreaks(weekly, entries, '2026-12-25').current.count, 1)
  const corrected = entries.map((entry) => ({ ...entry, amount: 20 }))
  const result = getHabitStreaks(weekly, corrected, '2026-12-25')
  assert.equal(result.current.count, 2)
  assert.equal(result.longest.weeks, 2)
})

test('calendar streaks survive year and daylight-saving boundaries and ignore future records', () => {
  for (const dates of [
    ['2026-12-30', '2026-12-31', '2027-01-01'],
    ['2026-10-31', '2026-11-01', '2026-11-02'],
  ]) {
    const dated = { ...habit, startDate: dates[0] }
    const result = getHabitStreaks(dated, records(...dates, '2027-02-01'), dates[2])
    assert.equal(result.current.count, 3)
    assert.equal(result.longest.days, 3)
  }
  const isolated = getStreaks([habit, { ...habit, id: 'other' }], records('2026-12-18'), '2026-12-18')
  assert.deepEqual(isolated.map((row) => row.current.count), [1, 0])
})
