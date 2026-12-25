import { addLocalDays, getWeekStart } from './dates.js'
import { getHabitProgress } from './habitProgress.js'
import { getHabitSchedule, isHabitScheduled } from './schedules.js'
import { getWeeklyProgress } from './weeklyProgress.js'

export function getHabitStreaks(habit, checkIns, today) {
  const entries = checkIns.filter((entry) => entry.habitId === habit.id
    && entry.date <= today && isHabitScheduled(habit, entry.date))
  const byDate = new Map(entries.map((entry) => [entry.date, entry]))
  const longest = { days: 0, weeks: 0 }
  const seen = { days: false, weeks: false }
  const currentUnit = getHabitSchedule(habit, today).weeklyTarget == null ? 'days' : 'weeks'
  let date = habit.startDate ?? entries.reduce((first, entry) => entry.date < first ? entry.date : first, today)
  let previousUnit = null
  let count = 0
  let hasOpportunities = false

  while (date <= today) {
    const unit = getHabitSchedule(habit, date).weeklyTarget == null ? 'days' : 'weeks'
    seen[unit] = true
    if (previousUnit !== unit) count = 0
    previousUnit = unit
    if (unit === 'weeks') {
      const start = getWeekStart(date)
      const weekEntries = Array.from({ length: 7 }, (_, index) => byDate.get(addLocalDays(start, index))).filter(Boolean)
      const weekly = getWeeklyProgress([habit], weekEntries, start, today).rows[0]?.weekly
      if (weekly?.target > 0) {
        hasOpportunities = true
        if (weekly.met) count += 1
        else if (weekly.ended) count = 0
      }
      date = addLocalDays(start, 7)
    } else {
      if (isHabitScheduled(habit, date)) {
        hasOpportunities = true
        if (getHabitProgress(habit, byDate.get(date), date).completed) count += 1
        else if (date < today) count = 0
      }
      date = addLocalDays(date, 1)
    }
    longest[unit] = Math.max(longest[unit], count)
  }

  return {
    id: habit.id, name: habit.name, archived: habit.archived,
    current: { count: previousUnit === currentUnit ? count : 0, unit: currentUnit },
    longest, seen, hasOpportunities,
  }
}

export function getStreaks(habits, checkIns, today) {
  const entries = new Map()
  for (const entry of checkIns) {
    if (!entries.has(entry.habitId)) entries.set(entry.habitId, [])
    entries.get(entry.habitId).push(entry)
  }
  return habits.map((habit) => getHabitStreaks(habit, entries.get(habit.id) ?? [], today))
}
