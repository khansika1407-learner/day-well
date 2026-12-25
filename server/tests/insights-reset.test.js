import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getInsights, getResetSummary } from '../../src/utils/insights.js'
import { buildResetPlan, isStoredReview } from '../../src/utils/weeklyReset.js'
import { everyDay } from '../../src/utils/schedules.js'

const habit = { id: 'walk', name: 'Walk', category: 'Movement', archived: false, tracking: 'checkoff', startDate: '2026-12-01', weekdays: everyDay }
const records = (habitId, ...dates) => dates.map((date) => ({ habitId, date }))

test('heatmaps have exactly 90 dated cells and separate flexible progress from fixed-day opportunities', () => {
  const weekly = { ...habit, id: 'weekly', weeklyTarget: 3 }
  const paused = { ...habit, id: 'paused', pauses: [{ startDate: '2026-12-24', endDate: '2026-12-25' }] }
  const result = getInsights([habit, weekly, paused], [
    ...records('walk', '2026-12-24', '2026-12-26'), ...records('weekly', '2026-12-24'), ...records('paused', '2026-12-24'),
  ], '2026-12-25')
  assert.equal(result.heatmap.length, 90)
  assert.equal(result.heatmap.at(-1).date, '2026-12-25')
  const day = result.heatmap.find((cell) => cell.date === '2026-12-24')
  assert.equal(day.expected, 1)
  assert.equal(day.completed, 1)
  assert.equal(day.weeklyCompleted, 1)
  assert.equal(result.streaks.find((row) => row.id === 'walk').current.count, 1)
})

test('comparisons use two completed weeks and represent insufficient daily and weekly data explicitly', () => {
  const short = getInsights([{ ...habit, startDate: '2026-12-25' }], [], '2026-12-25')
  assert.equal(short.comparison.dailyChange, null)
  assert.equal(short.comparison.weeklyChange, null)
  const result = getInsights([habit], records('walk', '2026-12-07', '2026-12-14', '2026-12-15', '2026-12-25'), '2026-12-25')
  assert.equal(result.comparison.previous.from, '2026-12-07')
  assert.equal(result.comparison.latest.through, '2026-12-20')
  assert.equal(result.comparison.previous.completed, 1)
  assert.equal(result.comparison.latest.completed, 2)
  assert.equal(result.comparison.dailyChange, 15)
  assert.equal(result.comparison.weeklyChange, null)
})

test('category and habit summaries retain quantity snapshots and do not mix daily opportunities with weekly goals', () => {
  const quantity = { ...habit, tracking: 'quantity', unit: 'pages', target: 200, busyDayTarget: 50 }
  const weekly = { ...habit, id: 'weekly', category: 'Learning', weeklyTarget: 1 }
  const result = getInsights([quantity, weekly], [
    { habitId: habit.id, date: '2026-12-24', unit: 'pages', amount: 10, target: 10, busyDayTarget: 5 },
    ...records('weekly', '2026-12-07', '2026-12-14'),
  ], '2026-12-25')
  assert.equal(result.habitSummaries[0].completed, 1)
  const learning = result.categories.find((row) => row.category === 'Learning')
  assert.equal(learning.expected, 0)
  assert.equal(learning.rate, null)
  assert.equal(learning.weekly.met, 2)
  assert.equal(learning.weekly.goals, 3)
  assert.equal(learning.weekly.rate, 67)
})

test('weekly reset reviews seven local dates including the open day and labels calendar-week goals separately', () => {
  const weekly = { ...habit, id: 'weekly', weeklyTarget: 3 }
  const summary = getResetSummary([habit, weekly], [
    ...records(habit.id, '2026-12-18', '2026-12-19', '2026-12-25'),
    ...records('weekly', '2026-12-21', '2026-12-23'),
  ], '2026-12-25')
  assert.equal(summary.from, '2026-12-19')
  assert.equal(summary.completed, 2)
  assert.equal(summary.expected, 7)
  assert.equal(summary.closedUnrecorded, 5)
  assert.equal(summary.weeklyGoals[0].completed, 2)
  assert.equal(summary.weeklyGoals[0].target, 3)
})

test('reset adjustments preserve pending rules and snapshots and follow prospective effective dates', () => {
  const quantity = { ...habit, tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5,
    scheduleChanges: [{ effectiveDate: '2026-12-28', weekdays: everyDay, weeklyTarget: 3 }],
  }
  const original = JSON.stringify(quantity)
  const plan = buildResetPlan(quantity, { habitId: habit.id, kind: 'quantity', target: 10, busyDayTarget: 3 }, '2026-12-25', true)
  assert.equal(plan.snapshot.effectiveDate, '2026-12-26')
  assert.equal(plan.habit.target, 20)
  assert.equal(plan.habit.targetChanges[0].target, 10)
  assert.deepEqual(plan.habit.scheduleChanges, quantity.scheduleChanges)
  assert.equal(JSON.stringify(quantity), original)
  const weekly = buildResetPlan(quantity, { habitId: habit.id, kind: 'weekly', weeklyTarget: 2 }, '2026-12-25', true)
  assert.equal(weekly.snapshot.effectiveDate, '2026-12-28')
  assert.equal(weekly.habit.scheduleChanges[0].weeklyTarget, 2)
  assert.throws(() => buildResetPlan(quantity, { habitId: habit.id, kind: 'quantity', target: 5, busyDayTarget: 5 }, '2026-12-25', true), /positive/)
})

test('saved reset validation preserves dated weekly keys and rejects invalid revisions or notes', () => {
  const review = { weekStart: '2026-12-21', from: '2026-12-19', through: '2026-12-25', note: 'Busy timetable', revision: 0, adjustment: null }
  assert.ok(isStoredReview(review))
  assert.equal(Boolean(isStoredReview({ ...review, weekStart: '2026-12-22' })), false)
  assert.equal(Boolean(isStoredReview({ ...review, revision: -1 })), false)
  assert.equal(Boolean(isStoredReview({ ...review, note: 'x'.repeat(1001) })), false)
})
