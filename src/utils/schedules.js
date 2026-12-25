import { addLocalDays, getLocalDate, getNextLocalDate, getWeekStart } from './dates.js'

export const weekdays = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 0, label: 'Sunday', short: 'Sun' },
]

export const everyDay = weekdays.map((day) => day.value)

export function isWeekdayList(days) {
  return Array.isArray(days) && days.length > 0
    && days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    && new Set(days).size === days.length
}

export function getHabitSchedule(habit, date) {
  let schedule = { weekdays: habit.weekdays ?? everyDay, weeklyTarget: habit.weeklyTarget ?? null }
  for (const change of habit.scheduleChanges ?? []) {
    if (change.effectiveDate <= date) schedule = { weekdays: change.weekdays, weeklyTarget: change.weeklyTarget ?? null }
  }
  return schedule
}

export function getHabitWeekdays(habit, date) {
  return getHabitSchedule(habit, date).weekdays
}

export function getScheduleEditDate(habit, values, date) {
  const monday = addLocalDays(getWeekStart(date), 7)
  return values.weeklyTarget != null || getHabitSchedule(habit, date).weeklyTarget != null
    || getHabitSchedule(habit, monday).weeklyTarget != null ? monday : getNextLocalDate(date)
}

export function getHabitScheduleLabel(habit, date) {
  const schedule = getHabitSchedule(habit, date)
  return schedule.weeklyTarget == null ? getScheduleLabel(schedule.weekdays)
    : `${schedule.weeklyTarget} ${schedule.weeklyTarget === 1 ? 'day' : 'days'} per week`
}

export function getScheduleLabel(days) {
  return days.length === 7 ? 'Daily habit'
    : weekdays.filter((day) => days.includes(day.value)).map((day) => day.short).join(', ')
}

export function isHabitScheduled(habit, date) {
  if (habit.startDate && date < habit.startDate) return false
  if (getHabitPause(habit, date)) return false
  let active = habit.activeChanges ? true : !habit.archived
  for (const change of habit.activeChanges ?? []) {
    if (change.effectiveDate <= date) active = change.active
  }
  return active && getHabitWeekdays(habit, date).includes(new Date(`${date}T12:00:00`).getDay())
}

export function getHabitPause(habit, date) {
  return habit.pauses?.find((pause) => pause.startDate <= date && date <= pause.endDate)
}

export function editSchedule(original, updated, date, hasHistory) {
  const effectiveDate = getScheduleEditDate(original, updated, date)
  const weekly = updated.weeklyTarget != null || getHabitSchedule(original, date).weeklyTarget != null
    || getHabitSchedule(original, effectiveDate).weeklyTarget != null
  if (!weekly && !hasHistory && original.startDate === date) {
    delete updated.scheduleChanges
    return
  }
  const planned = getHabitSchedule(original, effectiveDate)
  const updatedDays = updated.weekdays ?? everyDay
  const weeklyTarget = updated.weeklyTarget ?? null
  updated.weekdays = original.weekdays ?? everyDay
  updated.weeklyTarget = original.weeklyTarget ?? null
  if (planned.weeklyTarget !== weeklyTarget
    || !everyDay.every((day) => planned.weekdays.includes(day) === updatedDays.includes(day))) {
    updated.scheduleChanges = [
      ...(original.scheduleChanges ?? []).filter((change) => change.effectiveDate < effectiveDate),
      { effectiveDate, weekdays: [...updatedDays], ...(weeklyTarget == null ? {} : { weeklyTarget }) },
    ]
  }
}

export function buildArchiveChange(habit, archived, date) {
  return {
    ...habit,
    archived,
    activeChanges: [
      ...(habit.activeChanges ?? []).filter((change) => change.effectiveDate < date),
      { effectiveDate: date, active: !archived },
    ],
  }
}

export function upgradeSchedules(habits, checkIns, today = getLocalDate()) {
  return habits.map((habit) => {
    if (habit.startDate !== undefined) return habit
    const startDate = checkIns.filter((entry) => entry.habitId === habit.id)
      .reduce((earliest, entry) => entry.date < earliest ? entry.date : earliest, today)
    return {
      ...habit,
      startDate,
      weekdays: habit.weekdays ?? [...everyDay],
      ...(habit.archived && !habit.activeChanges
        ? { activeChanges: [{ effectiveDate: today, active: false }] } : {}),
    }
  })
}
