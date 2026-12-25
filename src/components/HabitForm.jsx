import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { categories, colours, icons, periods, validateHabit } from '../data/habitOptions.js'
import { getQuantityTargets } from '../utils/habitProgress.js'
import { getLocalDate, getNextLocalDate } from '../utils/dates.js'
import { everyDay, getHabitSchedule, getScheduleEditDate, weekdays } from '../utils/schedules.js'

export default function HabitForm({ habit, initialValues, hasHistory = false, onSave, onCancel, storageError, today = getLocalDate() }) {
  const planned = habit?.tracking === 'quantity'
    ? getQuantityTargets(habit, getNextLocalDate(today))
    : { target: '', busyDayTarget: null }
  const schedule = habit ? getHabitSchedule(habit, getScheduleEditDate(habit, {}, today))
    : { weekdays: everyDay, weeklyTarget: null }
  const [values, setValues] = useState({
    name: habit?.name ?? initialValues?.name ?? '',
    description: habit?.description ?? initialValues?.description ?? '',
    category: habit?.category ?? 'Wellbeing',
    period: habit?.period ?? initialValues?.period ?? 'Morning',
    icon: habit?.icon ?? 'leaf',
    tone: habit?.tone ?? 'blue',
    tracking: habit?.tracking ?? 'checkoff',
    unit: habit?.unit ?? '',
    target: String(planned.target),
    busyDayTarget: planned.busyDayTarget == null ? '' : String(planned.busyDayTarget),
    weekdays: [...schedule.weekdays],
    scheduleType: schedule.weeklyTarget === null ? 'weekdays' : 'weekly',
    weeklyTarget: String(schedule.weeklyTarget ?? 3),
  })
  const [error, setError] = useState('')
  const errorRef = useRef(null)

  function updateField(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setError('')
  }

  function handleSubmit(event) {
    event.preventDefault()
    const { unit, target, busyDayTarget, scheduleType, weeklyTarget, ...fields } = values
    const details = {
      ...fields,
      weekdays: scheduleType === 'weekly' ? [...everyDay] : fields.weekdays,
      weeklyTarget: scheduleType === 'weekly' ? Number(weeklyTarget) : null,
    }
    const habitValues = values.tracking === 'quantity'
      ? {
          ...details,
          unit: unit.trim(),
          target: target.trim() === '' ? NaN : Number(target),
          busyDayTarget: busyDayTarget.trim() === '' ? null : Number(busyDayTarget),
        }
      : details
    const validationError = validateHabit(habitValues)
    if (validationError) {
      setError(validationError)
      requestAnimationFrame(() => errorRef.current?.focus())
      return
    }
    onSave({
      ...habitValues,
      name: values.name.trim(),
      description: values.description.trim(),
    })
  }

  return (
    <form className="habit-form" onSubmit={handleSubmit} noValidate>
      <p className="form-description">{initialValues ? 'AI-generated draft. Review every field. Nothing is saved until you select Create habit.' : 'Start small. You can always edit the details later.'}</p>
      <label htmlFor="habit-name">Habit name <span>(required)</span></label>
      <input
        id="habit-name"
        name="name"
        value={values.name}
        onChange={updateField}
        maxLength={80}
        placeholder="e.g. Read before bed"
        required
        data-autofocus
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'habit-form-error' : undefined}
      />
      <label htmlFor="habit-description">Description <span>(optional)</span></label>
      <textarea
        id="habit-description"
        name="description"
        value={values.description}
        onChange={updateField}
        maxLength={200}
        rows={2}
        placeholder="A little reminder of why this matters to you."
      />
      <div className="form-columns">
        <div>
          <label htmlFor="habit-category">Category</label>
          <select id="habit-category" name="category" value={values.category} onChange={updateField}>
            {categories.map((category) => <option key={category}>{category}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="habit-period">Time of day</label>
          <select id="habit-period" name="period" value={values.period} onChange={updateField}>
            {periods.map((period) => <option key={period}>{period}</option>)}
          </select>
        </div>
      </div>
      <p className="time-of-day-note">Time of day is just a label to organise your routine, not a deadline.</p>
      <label htmlFor="habit-schedule">Schedule type</label>
      <select id="habit-schedule" name="scheduleType" value={values.scheduleType} onChange={updateField}>
        <option value="weekdays">Specific weekdays / daily</option>
        <option value="weekly">Flexible days per week</option>
      </select>
      {values.scheduleType === 'weekly' ? <>
        <label htmlFor="habit-weekly-target">Days per week</label>
        <input id="habit-weekly-target" name="weeklyTarget" type="number" min="1" max="7" step="1" required value={values.weeklyTarget} onChange={updateField} />
        <p className="time-of-day-note">Choose any days from Monday to Sunday. Only one full completion per date counts; busy-day wins stay separate. A shortened first week is adjusted to its available days.</p>
      </> : <fieldset>
        <legend>Repeat on</legend>
        <div className="weekday-options">
          {weekdays.map((day) => (
            <label key={day.value}>
              <input
                type="checkbox"
                checked={values.weekdays.includes(day.value)}
                aria-label={day.label}
                onChange={(event) => {
                  setValues((current) => ({
                    ...current,
                    weekdays: event.target.checked
                      ? everyDay.filter((value) => value === day.value || current.weekdays.includes(value))
                      : current.weekdays.filter((value) => value !== day.value),
                  }))
                  setError('')
                }}
              />
              <span>{day.short}</span>
            </label>
          ))}
        </div>
      </fieldset>}
      <p className="time-of-day-note">{habit && (values.scheduleType === 'weekly' || schedule.weeklyTarget !== null || hasHistory || habit.startDate < today)
        ? `Schedule changes start ${getScheduleEditDate(habit, { weeklyTarget: values.scheduleType === 'weekly' ? Number(values.weeklyTarget) : null }, today)}; earlier dates stay unchanged.`
        : values.scheduleType === 'weekly' ? 'New habits start today. Weekly goals reset each Monday.'
          : 'Select every day for a daily habit, or choose specific weekdays.'}</p>
      <label htmlFor="habit-tracking">Tracking type</label>
      <select id="habit-tracking" name="tracking" value={values.tracking} onChange={updateField} disabled={hasHistory}>
        <option value="checkoff">Simple check-off</option>
        <option value="quantity">Quantity target</option>
      </select>
      {values.tracking === 'quantity' && <>
        <label htmlFor="habit-unit">Unit</label>
        <input id="habit-unit" name="unit" value={values.unit} onChange={updateField} maxLength={20} placeholder="e.g. pages, minutes, km" required readOnly={hasHistory} />
        <div className="form-columns">
          <div>
            <label htmlFor="habit-target">Normal target</label>
            <input id="habit-target" name="target" type="number" step="any" min="0" value={values.target} onChange={updateField} placeholder="e.g. 20" required />
          </div>
          <div>
            <label htmlFor="habit-busy-target">Busy-day target <span>(optional)</span></label>
            <input id="habit-busy-target" name="busyDayTarget" type="number" step="any" min="0" value={values.busyDayTarget} onChange={updateField} placeholder="e.g. 5" />
          </div>
        </div>
        <p className="time-of-day-note">The busy-day target is a smaller fallback, not full completion.</p>
      </>}
      {hasHistory && <p className="schedule-note">Tracking type and unit stay fixed to preserve history.{values.tracking === 'quantity' && ` Target changes start ${getNextLocalDate(today)}; today's targets stay unchanged.`}</p>}
      <fieldset>
        <legend>Icon</legend>
        <div className="option-list">
          {icons.map(({ value, label, component: Icon }) => (
            <label className="icon-option" key={value} title={label}>
              <input type="radio" name="icon" value={value} checked={values.icon === value} onChange={updateField} aria-label={label} />
              <span><Icon size={21} aria-hidden="true" /></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Colour</legend>
        <div className="option-list">
          {colours.map(({ value, label }) => (
            <label className="colour-option" key={value} title={label}>
              <input type="radio" name="tone" value={value} checked={values.tone === value} onChange={updateField} aria-label={label} />
              <span className={`tone-${value}`}><Check size={18} aria-hidden="true" /></span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="schedule-note">{values.scheduleType === 'weekly'
        ? 'The weekly goal counts completed days, not repetitions or a combined weekly quantity. Quantity targets still apply to each day.'
        : 'Track daily or on your selected weekdays. Flexible weekly goals are available under Schedule type.'}</p>
      {error && <p className="form-error" id="habit-form-error" role="alert" ref={errorRef} tabIndex={-1}>{error}</p>}
      {storageError && <p className="form-error" role="alert">{storageError}</p>}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="primary-button" type="submit">{habit ? 'Save changes' : 'Create habit'}</button>
      </div>
    </form>
  )
}
