import {
  BedDouble,
  BookOpen,
  Droplets,
  Dumbbell,
  Footprints,
  Heart,
  Leaf,
  Moon,
  Music,
  NotebookPen,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Target,
  Utensils,
} from 'lucide-react'
import { isDateKey } from '../utils/dates.js'
import { isWeekdayList } from '../utils/schedules.js'
import { validatePauseHistory } from '../utils/pauses.js'

export const categories = ['Wellbeing', 'Learning', 'Movement', 'Mindfulness', 'Work', 'Personal']
export const periods = ['Morning', 'Afternoon', 'Evening', 'Night']

export const periodIcons = {
  Morning: Sunrise,
  Afternoon: Sun,
  Evening: Sunset,
  Night: Moon,
}

export const icons = [
  { value: 'leaf', label: 'Leaf', component: Leaf },
  { value: 'water', label: 'Water', component: Droplets },
  { value: 'focus', label: 'Focus', component: Target },
  { value: 'move', label: 'Movement', component: Footprints },
  { value: 'read', label: 'Book', component: BookOpen },
  { value: 'journal', label: 'Journal', component: NotebookPen },
  { value: 'skincare', label: 'Skincare', component: Sparkles },
  { value: 'exercise', label: 'Exercise', component: Dumbbell },
  { value: 'sleep', label: 'Sleep', component: BedDouble },
  { value: 'meals', label: 'Meals', component: Utensils },
  { value: 'music', label: 'Music', component: Music },
  { value: 'selfcare', label: 'Self-care', component: Heart },
]

export const colours = [
  { value: 'blue', label: 'Blue' },
  { value: 'purple', label: 'Purple' },
  { value: 'orange', label: 'Orange' },
  { value: 'amber', label: 'Amber' },
  { value: 'pink', label: 'Pink' },
]

export function validateTargets(target, busyDayTarget = null) {
  if (!Number.isFinite(target) || target <= 0) return 'The normal target must be a number greater than zero.'
  if (busyDayTarget !== null && (!Number.isFinite(busyDayTarget) || busyDayTarget <= 0 || busyDayTarget >= target)) {
    return 'The busy-day target must be greater than zero and smaller than the normal target.'
  }
  return ''
}

export function validateHabit(habit) {
  if (!habit.name.trim()) return 'Give your habit a name.'
  if (habit.name.trim().length > 80) return 'Keep the name to 80 characters or fewer.'
  if (habit.description.trim().length > 200) return 'Keep the description to 200 characters or fewer.'
  if (!categories.includes(habit.category)) return 'Choose a category from the list.'
  if (!periods.includes(habit.period)) return 'Choose a time of day from the list.'
  if (!icons.some((icon) => icon.value === habit.icon)) return 'Choose an icon from the list.'
  if (!colours.some((colour) => colour.value === habit.tone)) return 'Choose a colour from the list.'
  if (habit.weekdays !== undefined && !isWeekdayList(habit.weekdays)) return 'Choose at least one weekday.'
  if (habit.weeklyTarget != null && (!Number.isInteger(habit.weeklyTarget)
    || habit.weeklyTarget < 1 || habit.weeklyTarget > 7 || habit.weekdays?.length !== 7)) {
    return 'Choose a whole number from 1 to 7 days per week. Weekly habits can be completed on any day.'
  }
  if (habit.startDate !== undefined && !isDateKey(habit.startDate)) return 'The saved start date is invalid.'
  if (habit.scheduleChanges !== undefined && (!Array.isArray(habit.scheduleChanges)
    || !habit.scheduleChanges.every((change, index, changes) => change !== null
      && typeof change === 'object' && isDateKey(change.effectiveDate)
      && isWeekdayList(change.weekdays)
      && (index === 0 || changes[index - 1].effectiveDate < change.effectiveDate)))) {
    return 'The saved weekday schedule is invalid.'
  }
  let previousWeeklyTarget = habit.weeklyTarget ?? null
  for (const change of habit.scheduleChanges ?? []) {
    const goal = change.weeklyTarget ?? null
    if ((goal !== null && (!Number.isInteger(goal) || goal < 1 || goal > 7 || change.weekdays.length !== 7))
      || ((goal !== null || previousWeeklyTarget !== null)
        && new Date(`${change.effectiveDate}T00:00:00Z`).getUTCDay() !== 1)) {
      return 'The saved weekly schedule is invalid.'
    }
    previousWeeklyTarget = goal
  }
  const pauseError = validatePauseHistory(habit)
  if (pauseError) return pauseError
  if (habit.activeChanges !== undefined && (!Array.isArray(habit.activeChanges)
    || !habit.activeChanges.every((change, index, changes) => change !== null
      && typeof change === 'object' && isDateKey(change.effectiveDate)
      && typeof change.active === 'boolean'
      && (index === 0 || changes[index - 1].effectiveDate < change.effectiveDate)))) {
    return 'The saved archive history is invalid.'
  }
  if (habit.tracking !== undefined && !['checkoff', 'quantity'].includes(habit.tracking)) return 'Choose a tracking type.'
  if (habit.tracking === 'quantity') {
    if (typeof habit.unit !== 'string' || !habit.unit.trim() || habit.unit.trim().length > 20) {
      return 'Enter a unit of up to 20 characters, such as pages or minutes.'
    }
    const targetError = validateTargets(habit.target, habit.busyDayTarget)
    if (targetError) return targetError
    if (habit.targetChanges !== undefined && (!Array.isArray(habit.targetChanges)
      || !habit.targetChanges.every((change, index, changes) => change !== null
        && typeof change === 'object'
        && isDateKey(change.effectiveDate)
        && validateTargets(change.target, change.busyDayTarget) === ''
        && (index === 0 || changes[index - 1].effectiveDate < change.effectiveDate)))) {
      return 'The saved target schedule is invalid.'
    }
  }
  return ''
}
