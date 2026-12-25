import { addLocalDays, getNextLocalDate, getWeekStart, isDateKey } from './dates.js'
import { getHabitSchedule } from './schedules.js'

export function pauseNeedsWholeWeeks(habit, pause) {
  return getHabitSchedule(habit, pause.startDate).weeklyTarget !== null
    || (habit.scheduleChanges ?? []).some((change) => change.effectiveDate > pause.startDate
      && change.effectiveDate <= pause.endDate && change.weeklyTarget != null)
}

export function validatePauseHistory(habit) {
  if (habit.pauses === undefined) return ''
  if (!Array.isArray(habit.pauses) || !habit.pauses.every((pause, index, pauses) => pause !== null
    && typeof pause === 'object' && isDateKey(pause.startDate) && isDateKey(pause.endDate)
    && pause.startDate >= '0001-01-01' && pause.startDate <= pause.endDate
    && (!habit.startDate || pause.startDate >= habit.startDate)
    && (index === 0 || pauses[index - 1].endDate < pause.startDate))) {
    return 'Pause dates must be valid, ordered, non-overlapping ranges on or after the habit start.'
  }
  if (habit.pauses.some((pause) => pauseNeedsWholeWeeks(habit, pause)
    && (getWeekStart(pause.startDate) !== pause.startDate
      || addLocalDays(getWeekStart(pause.endDate), 6) !== pause.endDate))) {
    return 'Pauses touching a weekly schedule must cover complete Monday-to-Sunday weeks. Adjust the pause before changing the schedule.'
  }
  return ''
}

export function getPauseMinimumDate(habit, today) {
  const monday = addLocalDays(getWeekStart(today), 7)
  return getHabitSchedule(habit, today).weeklyTarget !== null
    || getHabitSchedule(habit, monday).weeklyTarget !== null ? monday : getNextLocalDate(today)
}

export function getPauseResumeDate(habit, pause, today) {
  return pauseNeedsWholeWeeks(habit, pause) ? addLocalDays(getWeekStart(today), 7) : getNextLocalDate(today)
}

export function planHabitPause(habit, pause, today) {
  if (habit.archived) throw new Error('Restore this habit before planning a new pause.')
  if (!isDateKey(pause.startDate) || pause.startDate < getPauseMinimumDate(habit, today)) {
    throw new Error(`Start the pause on ${getPauseMinimumDate(habit, today)} or later. Today and past dates stay unchanged.`)
  }
  const updated = { ...habit, pauses: [...(habit.pauses ?? []), pause].sort((a, b) => a.startDate.localeCompare(b.startDate)) }
  const error = validatePauseHistory(updated)
  if (error) throw new Error(error)
  return updated
}

export function endHabitPause(habit, startDate, today) {
  const pause = habit.pauses?.find((item) => item.startDate === startDate)
  if (!pause) throw new Error('That pause no longer exists. Reopen the pause manager.')
  const resume = getPauseResumeDate(habit, pause, today)
  if (pause.startDate <= today && pause.endDate < resume) throw new Error('This pause cannot be shortened further without changing today or past dates.')
  return {
    ...habit,
    pauses: habit.pauses.flatMap((item) => item !== pause ? [item]
      : item.startDate > today ? [] : [{ ...item, endDate: addLocalDays(resume, -1) }]),
  }
}
