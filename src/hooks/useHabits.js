import { useState } from 'react'
import { validateHabit, validateTargets } from '../data/habitOptions.js'
import { addLocalDays, getTrackingDate, getWeekStart, isDateKey } from '../utils/dates.js'
import { isTimeZone } from '../utils/timeZones.js'
import { buildHabitEdit, getQuantityTargets } from '../utils/habitProgress.js'
import { buildArchiveChange, isHabitScheduled, upgradeSchedules } from '../utils/schedules.js'
import { endHabitPause, planHabitPause, validatePauseHistory } from '../utils/pauses.js'
import { buildResetPlan, isStoredReview } from '../utils/weeklyReset.js'

const storageKey = 'daywell.habits.v1'

function isStoredHabit(habit) {
  return habit !== null
    && typeof habit === 'object'
    && typeof habit.id === 'string'
    && habit.id.length > 0
    && typeof habit.name === 'string'
    && typeof habit.description === 'string'
    && typeof habit.archived === 'boolean'
    && validateHabit(habit) === ''
}

function isStoredCheckIn(entry, habitsById) {
  if (entry === null || typeof entry !== 'object' || !isDateKey(entry.date)) return false
  const habit = habitsById.get(entry.habitId)
  if (!habit) return false
  if (habit.tracking !== 'quantity') return entry.amount === undefined
  return Number.isFinite(entry.amount) && entry.amount > 0
    && entry.unit === habit.unit
    && validateTargets(entry.target, entry.busyDayTarget) === ''
}

function readHabits() {
  let saved
  try {
    saved = localStorage.getItem(storageKey)
  } catch {
    return {
      habits: [],
      checkIns: [],
      error: 'Browser storage is unavailable. Enable site storage and reload before adding habits.',
      blocked: true,
    }
  }

  if (saved === null) return { habits: [], checkIns: [], savedValue: null, error: '', blocked: false }

  try {
    const data = JSON.parse(saved)
    const reviews = data.reviews ?? []
    if (data?.version !== 1 || (data.timeZone != null && !isTimeZone(data.timeZone)) || !Array.isArray(data.habits)
      || !data.habits.every(isStoredHabit) || !Array.isArray(reviews) || !reviews.every(isStoredReview)
      || new Set(reviews.map((review) => review.weekStart)).size !== reviews.length) {
      throw new Error('Invalid saved habits')
    }
    const habitIds = new Set(data.habits.map((habit) => habit.id))
    const habitsById = new Map(data.habits.map((habit) => [habit.id, habit]))
    const checkIns = data.checkIns === undefined ? [] : data.checkIns
    if (habitIds.size !== data.habits.length
      || !Array.isArray(checkIns)
      || !checkIns.every((entry) => isStoredCheckIn(entry, habitsById))
      || new Set(checkIns.map((entry) => JSON.stringify([entry.habitId, entry.date]))).size !== checkIns.length) {
      throw new Error('Invalid saved check-ins')
    }
    const timeZone = data.timeZone ?? null
    const habits = upgradeSchedules(data.habits, checkIns, getTrackingDate(timeZone ?? undefined))
    if (habits.some((habit, index) => habit !== data.habits[index])) {
      const upgraded = JSON.stringify({ version: 1, habits, checkIns, ...(timeZone === null ? {} : { timeZone }), ...(reviews.length ? { reviews } : {}) })
      try {
        if (localStorage.getItem(storageKey) !== saved) throw new Error('Saved data changed')
        localStorage.setItem(storageKey, upgraded)
        saved = upgraded
      } catch {
        return {
          habits: [], checkIns: [], blocked: true,
          error: 'Your saved habits need a schedule update, but browser storage could not save it. Nothing was overwritten. Enable storage or free some space, then reload.',
        }
      }
    }
    return { habits, checkIns, reviews, timeZone, savedValue: saved, error: '', blocked: false }
  } catch {
    return {
      habits: [],
      checkIns: [],
      error: "Saved habits could not be read safely, including their check-ins. Nothing has been overwritten. To start fresh, clear this site's saved data in your browser settings and reload.",
      blocked: true,
    }
  }
}

export function useHabits() {
  const [state, setState] = useState(readHabits)

  function saveTracker(habits, checkIns, timeZone = state.timeZone ?? null, reviews = state.reviews ?? []) {
    if (state.blocked) return false

    try {
      if (localStorage.getItem(storageKey) !== state.savedValue) {
        setState((current) => ({
          ...current,
          error: 'Your saved habits changed in another tab. Reload this page before saving again so newer changes are not overwritten.',
        }))
        return false
      }
      const savedValue = JSON.stringify({ version: 1, habits, checkIns, ...(timeZone === null ? {} : { timeZone }), ...(reviews.length ? { reviews } : {}) })
      localStorage.setItem(storageKey, savedValue)
      setState({ habits, checkIns, reviews, timeZone, savedValue, error: '', blocked: false })
      return true
    } catch {
      setState((current) => ({
        ...current,
        error: 'Your changes could not be saved. Browser storage may be full or disabled. Nothing was changed; free some space or enable storage, then try again.',
      }))
      return false
    }
  }

  function saveHabits(habits) {
    const habitIds = new Set(habits.map((habit) => habit.id))
    return saveTracker(habits, state.checkIns.filter((entry) => habitIds.has(entry.habitId)))
  }

  function findTrackableHabit(habitId, date, allowPast) {
    if (state.blocked) return null
    const today = getTrackingDate(state.timeZone ?? undefined)
    if (!isDateKey(date) || date > today || (!allowPast && date !== today)) {
      setState((current) => ({ ...current, error: 'This date cannot be updated. Future check-ins are not allowed; reopen the form for the date you want to record.' }))
      return null
    }
    const habit = state.habits.find((habit) => habit.id === habitId)
    const existing = state.checkIns.some((entry) => entry.habitId === habitId && entry.date === date)
    if (!habit || (!allowPast && habit.archived) || (!isHabitScheduled(habit, date) && !existing)) {
      setState((current) => ({ ...current, error: 'This habit was not scheduled on that date. No check-in was changed.' }))
      return null
    }
    return habit
  }

  function setHabitCompletion(habitId, completed, date, allowPast = false) {
    const habit = findTrackableHabit(habitId, date, allowPast)
    if (!habit || habit.tracking === 'quantity') return false
    const checkIns = state.checkIns.filter((entry) => entry.habitId !== habitId || entry.date !== date)
    if (completed) checkIns.push({ habitId, date })
    return saveTracker(state.habits, checkIns)
  }

  function setHabitAmount(habitId, amount, date, allowPast = false) {
    const habit = findTrackableHabit(habitId, date, allowPast)
    if (!habit || habit.tracking !== 'quantity' || !Number.isFinite(amount) || amount < 0) return false
    const previous = state.checkIns.find((entry) => entry.habitId === habitId && entry.date === date)
    const targets = previous ?? getQuantityTargets(habit, date)
    const checkIns = state.checkIns.filter((entry) => entry.habitId !== habitId || entry.date !== date)
    if (amount > 0) {
      checkIns.push({
        habitId,
        date,
        amount,
        unit: habit.unit,
        target: targets.target,
        busyDayTarget: targets.busyDayTarget ?? null,
      })
    }
    return saveTracker(state.habits, checkIns)
  }

  function updateHabit(habit, values) {
    const updated = buildHabitEdit(habit, values, getTrackingDate(state.timeZone ?? undefined), state.checkIns.some((entry) => entry.habitId === habit.id))
    const error = validatePauseHistory(updated)
    if (error) {
      setState((current) => ({ ...current, error }))
      return false
    }
    return saveHabits(state.habits.map((item) => item.id === habit.id ? updated : item))
  }

  function updatePauses(habit, operation) {
    try {
      const updated = operation(habit, getTrackingDate(state.timeZone ?? undefined))
      return saveHabits(state.habits.map((item) => item.id === habit.id ? updated : item))
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
      return false
    }
  }

  function saveReset(values) {
    try {
      const date = getTrackingDate(state.timeZone ?? undefined)
      if (values.date !== date) throw new Error('The tracking date changed. Reopen and preview the reset again.')
      const weekStart = getWeekStart(date)
      const reviews = state.reviews ?? []
      const previous = reviews.find((review) => review.weekStart === weekStart)
      if ((previous?.revision ?? null) !== values.expectedRevision) throw new Error('This reset changed. Reload before saving.')
      if (typeof values.note !== 'string' || values.note.length > 1000) throw new Error('Keep the note to 1000 characters or fewer.')
      let habits = state.habits
      let adjustment = previous?.adjustment ?? null
      if (values.adjustment) {
        const habit = habits.find((habit) => habit.id === values.adjustment.habitId)
        const plan = buildResetPlan(habit, values.adjustment, date, state.checkIns.some((entry) => entry.habitId === habit?.id))
        habits = habits.map((habit) => habit.id === plan.habit.id ? plan.habit : habit)
        adjustment = plan.snapshot
      }
      const review = {
        weekStart, from: addLocalDays(date, -6), through: date, note: values.note.trim(),
        adjustment, revision: previous ? previous.revision + 1 : 0,
      }
      return saveTracker(habits, state.checkIns, state.timeZone ?? null,
        [...reviews.filter((item) => item.weekStart !== weekStart), review])
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
      return false
    }
  }

  return {
    habits: state.habits,
    checkIns: state.checkIns,
    reviews: state.reviews ?? [],
    saveReset,
    storageError: state.error,
    storageBlocked: state.blocked,
    timeZone: state.timeZone ?? null,
    changeTimeZone: (timeZone) => {
      if (timeZone !== null && !isTimeZone(timeZone)) return false
      return saveTracker(state.habits, state.checkIns, timeZone)
    },
    saveHabits,
    createHabit: (values) => saveHabits([...state.habits, {
      ...values, id: crypto.randomUUID(), archived: false, startDate: getTrackingDate(state.timeZone ?? undefined),
    }]),
    updateHabit,
    planPause: (habit, values) => updatePauses(habit, (original, date) => planHabitPause(original, values, date)),
    endPause: (habit, startDate) => updatePauses(habit, (original, date) => endHabitPause(original, startDate, date)),
    archiveHabit: (habit) => saveHabits(state.habits.map((item) => item.id === habit.id
      ? buildArchiveChange(item, !item.archived, getTrackingDate(state.timeZone ?? undefined)) : item)),
    deleteHabit: (habit) => saveHabits(state.habits.filter((item) => item.id !== habit.id)),
    setHabitCompletion: (habit, ...args) => setHabitCompletion(habit.id, ...args),
    setHabitAmount: (habit, ...args) => setHabitAmount(habit.id, ...args),
  }
}
