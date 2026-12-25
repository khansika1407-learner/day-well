import { addLocalDays } from './dates.js'
import { getHabitProgress } from './habitProgress.js'
import { getHabitPause, getHabitSchedule, isHabitScheduled } from './schedules.js'

export function getWeeklyProgress(habits, checkIns, start, today) {
  const dates = Array.from({ length: 7 }, (_, index) => addLocalDays(start, index))
  const entries = new Map(checkIns.map((entry) => [JSON.stringify([entry.habitId, entry.date]), entry]))
  const summary = { expected: 0, completed: 0, busyDay: 0, partial: 0, unrecorded: 0 }
  const rows = habits.map((habit) => {
    const weeklyTarget = getHabitSchedule(habit, start).weeklyTarget
    const days = dates.map((date) => {
      const entry = entries.get(JSON.stringify([habit.id, date]))
      const scheduled = isHabitScheduled(habit, date)
      const paused = Boolean(getHabitPause(habit, date))
      const available = scheduled || Boolean(entry)
      const future = date > today
      const progress = getHabitProgress(habit, entry, date)
      let status = 'Not scheduled'
      if (habit.startDate && date < habit.startDate) status = 'Before start date'
      if (available) {
        status = future ? 'Future date' : progress.completed ? 'Full completion'
          : progress.busyDay ? 'Busy-day target met' : progress.partial ? 'Partial progress'
            : date === today ? 'Not started' : 'Not recorded'
        if (!future && !paused && weeklyTarget === null) {
          summary.expected += 1
          if (progress.completed) summary.completed += 1
          else if (progress.busyDay) summary.busyDay += 1
          else if (progress.partial) summary.partial += 1
          else summary.unrecorded += 1
        }
      }
      if (paused) status = entry ? `${status} (paused date)` : 'Paused'
      return { date, progress, status, available, future, paused }
    })
    let weekly = null
    if (weeklyTarget !== null) {
      const eligible = days.filter((day) => day.available && !day.paused)
      const recorded = eligible.filter((day) => !day.future)
      const target = Math.min(weeklyTarget, eligible.length)
      const completed = recorded.filter((day) => day.progress.completed).length
      weekly = {
        target, plannedTarget: weeklyTarget, completed,
        busyDay: recorded.filter((day) => day.progress.busyDay).length,
        partial: recorded.filter((day) => day.progress.partial).length,
        met: target > 0 && completed >= target,
        remaining: Math.max(0, target - completed),
        ended: dates[6] < today,
        paused: target === 0 && days.some((day) => day.paused),
      }
    }
    return { habit, days, weekly }
  }).filter((row) => row.days.some((day) => day.available || day.paused))

  return { dates, rows, summary }
}
