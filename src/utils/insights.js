import { addLocalDays, getWeekStart } from './dates.js'
import { getHabitProgress } from './habitProgress.js'
import { getHabitSchedule, isHabitScheduled } from './schedules.js'
import { getStreaks } from './streaks.js'
import { getWeeklyProgress } from './weeklyProgress.js'

const empty = () => ({ expected: 0, completed: 0, busyDay: 0, partial: 0, closedUnrecorded: 0, weeklyCompleted: 0, weeklyBusyDay: 0, weeklyPartial: 0 })
const rate = (completed, expected) => expected ? Math.round(completed / expected * 100) : null

function calendar(habits, checkIns, from, through, today = through) {
  const entries = new Map(checkIns.map((entry) => [JSON.stringify([entry.habitId, entry.date]), entry]))
  const days = []
  for (let date = from; date <= through; date = addLocalDays(date, 1)) {
    const totals = empty()
    for (const habit of habits) {
      if (!isHabitScheduled(habit, date)) continue
      const progress = getHabitProgress(habit, entries.get(JSON.stringify([habit.id, date])), date)
      const weekly = getHabitSchedule(habit, date).weeklyTarget !== null
      if (!weekly) totals.expected += 1
      if (progress.completed) totals[weekly ? 'weeklyCompleted' : 'completed'] += 1
      else if (progress.busyDay) totals[weekly ? 'weeklyBusyDay' : 'busyDay'] += 1
      else if (progress.partial) totals[weekly ? 'weeklyPartial' : 'partial'] += 1
      else if (!weekly && date < today) totals.closedUnrecorded += 1
    }
    days.push({ date, ...totals })
  }
  return days
}

export function getPeriodMetrics(habits, checkIns, from, through, today) {
  const days = calendar(habits, checkIns, from, through, today)
  const totals = days.reduce((sum, day) => {
    for (const key of Object.keys(sum)) sum[key] += day[key]
    return sum
  }, empty())
  let goals = 0
  let met = 0
  for (let start = getWeekStart(from); addLocalDays(start, 6) <= through; start = addLocalDays(start, 7)) {
    if (start < from || addLocalDays(start, 6) >= today) continue
    const eligible = checkIns.filter((entry) => entry.date >= start && entry.date <= addLocalDays(start, 6))
    for (const row of getWeeklyProgress(habits, eligible, start, today).rows) {
      if (row.weekly?.target > 0) {
        goals += 1
        if (row.weekly.met) met += 1
      }
    }
  }
  return { ...totals, rate: rate(totals.completed, totals.expected), weekly: { met, goals, rate: rate(met, goals) } }
}

export function getInsights(habits, checkIns, today) {
  const byId = new Map(habits.map((habit) => [habit.id, habit]))
  const eligible = checkIns.filter((entry) => entry.date <= today
    && byId.has(entry.habitId) && isHabitScheduled(byId.get(entry.habitId), entry.date))
  const from = addLocalDays(today, -89)
  const monday = getWeekStart(today)
  const previous = getPeriodMetrics(habits, eligible, addLocalDays(monday, -14), addLocalDays(monday, -8), today)
  const latest = getPeriodMetrics(habits, eligible, addLocalDays(monday, -7), addLocalDays(monday, -1), today)
  const habitSummaries = habits.map((habit) => ({
    id: habit.id, name: habit.name, category: habit.category, archived: habit.archived,
    ...getPeriodMetrics([habit], eligible.filter((entry) => entry.habitId === habit.id), from, today, today),
  }))
  const categories = [...new Set(habits.map((habit) => habit.category))].map((category) => ({
    category,
    ...getPeriodMetrics(habits.filter((habit) => habit.category === category), eligible, from, today, today),
  }))
  return {
    date: today, from, streaks: getStreaks(habits, eligible, today),
    heatmap: calendar(habits, eligible, from, today), habitSummaries, categories,
    comparison: {
      previous: { from: addLocalDays(monday, -14), through: addLocalDays(monday, -8), ...previous },
      latest: { from: addLocalDays(monday, -7), through: addLocalDays(monday, -1), ...latest },
      dailyChange: previous.rate === null || latest.rate === null ? null : latest.rate - previous.rate,
      weeklyChange: previous.weekly.rate === null || latest.weekly.rate === null ? null : latest.weekly.rate - previous.weekly.rate,
    },
  }
}

export function getResetSummary(habits, checkIns, today) {
  const from = addLocalDays(today, -6)
  const eligible = checkIns.filter((entry) => entry.date <= today
    && habits.some((habit) => habit.id === entry.habitId && isHabitScheduled(habit, entry.date)))
  return {
    date: today, from, through: today, weekStart: getWeekStart(today),
    ...getPeriodMetrics(habits, eligible, from, today, today),
    weeklyGoals: getWeeklyProgress(habits, eligible, getWeekStart(today), today).rows
      .filter((row) => row.weekly).map(({ habit, weekly }) => ({ id: habit.id, name: habit.name, ...weekly })),
  }
}
