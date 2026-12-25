import { getNextLocalDate } from './dates.js'
import { editSchedule } from './schedules.js'

export function getQuantityTargets(habit, date) {
  let targets = { target: habit.target, busyDayTarget: habit.busyDayTarget ?? null }
  for (const change of habit.targetChanges ?? []) {
    if (change.effectiveDate <= date) {
      targets = { target: change.target, busyDayTarget: change.busyDayTarget ?? null }
    }
  }
  return targets
}

export function getHabitProgress(habit, entry, date) {
  if (habit.tracking !== 'quantity') {
    return { quantity: false, completed: Boolean(entry), busyDay: false, partial: false }
  }

  const targets = entry ?? getQuantityTargets(habit, date)
  const amount = entry?.amount ?? 0
  const completed = amount >= targets.target
  const busyDay = !completed && targets.busyDayTarget != null && amount >= targets.busyDayTarget
  return {
    quantity: true,
    amount,
    target: targets.target,
    busyDayTarget: targets.busyDayTarget ?? null,
    unit: habit.unit,
    completed,
    busyDay,
    partial: amount > 0 && !completed && !busyDay,
    percentage: completed ? 100 : Math.min(99, Math.floor((amount / targets.target) * 100)),
  }
}

export function buildHabitEdit(original, values, date, hasHistory) {
  const updated = { ...original, ...values }
  editSchedule(original, updated, date, hasHistory)
  if (hasHistory) {
    updated.tracking = original.tracking ?? 'checkoff'
  }
  if (updated.tracking !== 'quantity') {
    delete updated.unit
    delete updated.target
    delete updated.busyDayTarget
    delete updated.targetChanges
    return updated
  }
  if (!hasHistory) {
    delete updated.targetChanges
    return updated
  }

  const tomorrow = getNextLocalDate(date)
  const planned = getQuantityTargets(original, tomorrow)
  updated.unit = original.unit
  updated.target = original.target
  updated.busyDayTarget = original.busyDayTarget ?? null
  if (values.target !== planned.target || values.busyDayTarget !== planned.busyDayTarget) {
    updated.targetChanges = [
      ...(original.targetChanges ?? []).filter((change) => change.effectiveDate < tomorrow),
      { effectiveDate: tomorrow, target: values.target, busyDayTarget: values.busyDayTarget },
    ]
  }
  return updated
}
