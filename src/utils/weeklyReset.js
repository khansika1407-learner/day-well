import { addLocalDays, getNextLocalDate, getWeekStart, isDateKey } from './dates.js'
import { buildHabitEdit, getQuantityTargets } from './habitProgress.js'
import { getHabitSchedule, getScheduleEditDate, getScheduleLabel, isWeekdayList } from './schedules.js'
import { validatePauseHistory } from './pauses.js'

export function buildResetPlan(habit, adjustment, date, hasHistory) {
  if (!habit || habit.archived || habit.id !== adjustment.habitId) throw new Error('Choose an active habit to adjust.')
  const schedule = getHabitSchedule(habit, getScheduleEditDate(habit, {}, date))
  const targets = getQuantityTargets(habit, getNextLocalDate(date))
  let patch
  let description
  if (adjustment.kind === 'quantity') {
    const { target, busyDayTarget } = adjustment
    if (habit.tracking !== 'quantity' || !Number.isFinite(target) || target <= 0
      || (busyDayTarget !== null && (!Number.isFinite(busyDayTarget) || busyDayTarget <= 0 || busyDayTarget >= target))) {
      throw new Error('Use a positive normal target and an optional smaller positive busy-day target.')
    }
    patch = { target, busyDayTarget }
    description = `Normal target: ${targets.target} -> ${target} ${habit.unit}. Busy-day target: ${targets.busyDayTarget ?? 'none'} -> ${busyDayTarget ?? 'none'}.`
  } else if (adjustment.kind === 'weekly') {
    if (schedule.weeklyTarget === null || !Number.isInteger(adjustment.weeklyTarget)
      || adjustment.weeklyTarget < 1 || adjustment.weeklyTarget > 7) throw new Error('Choose a weekly goal from 1 to 7.')
    patch = { weeklyTarget: adjustment.weeklyTarget }
    description = `Weekly goal: ${schedule.weeklyTarget} -> ${adjustment.weeklyTarget} completed days.`
  } else if (adjustment.kind === 'weekdays') {
    if (schedule.weeklyTarget !== null || !isWeekdayList(adjustment.weekdays)) throw new Error('Choose at least one valid weekday for a fixed-day habit.')
    patch = { weekdays: adjustment.weekdays }
    description = `Schedule: ${getScheduleLabel(schedule.weekdays)} -> ${getScheduleLabel(adjustment.weekdays)}.`
  } else throw new Error('Choose a supported routine adjustment.')
  const updated = buildHabitEdit(habit, { ...habit, ...schedule, ...targets, ...patch }, date, hasHistory)
  const error = validatePauseHistory(updated)
  if (error) throw new Error(error)
  const effectiveDate = adjustment.kind === 'quantity'
    ? hasHistory ? getNextLocalDate(date) : date
    : !hasHistory && habit.startDate === date && schedule.weeklyTarget === null
      && getHabitSchedule(habit, date).weeklyTarget === null ? date : getScheduleEditDate(habit, patch, date)
  return {
    habit: updated,
    snapshot: { habitId: habit.id, habitName: habit.name, kind: adjustment.kind, description, effectiveDate },
  }
}

export function isStoredReview(review) {
  return review && isDateKey(review.weekStart) && isDateKey(review.from) && isDateKey(review.through)
    && review.weekStart === getWeekStart(review.through)
    && review.from === addLocalDays(review.through, -6)
    && typeof review.note === 'string' && review.note.length <= 1000
    && Number.isInteger(review.revision) && review.revision >= 0
    && (review.adjustment === null || (review.adjustment
      && typeof review.adjustment.habitId === 'string' && typeof review.adjustment.habitName === 'string'
      && ['quantity', 'weekly', 'weekdays'].includes(review.adjustment.kind)
      && typeof review.adjustment.description === 'string' && isDateKey(review.adjustment.effectiveDate)))
}
