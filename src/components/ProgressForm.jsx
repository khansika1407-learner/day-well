import { useRef, useState } from 'react'
import { getHabitProgress } from '../utils/habitProgress.js'

export default function ProgressForm({ habit, progress, dated = false, onSave, onCancel, error }) {
  const [amount, setAmount] = useState(progress.amount ? String(progress.amount) : '')
  const [validationError, setValidationError] = useState('')
  const errorRef = useRef(null)
  const number = amount.trim() === '' ? NaN : Number(amount)
  const valid = Number.isFinite(number) && number >= 0
  const preview = valid
    ? getHabitProgress(habit, { ...progress, amount: number }, '')
    : null

  function handleSubmit(event) {
    event.preventDefault()
    if (!valid) {
      setValidationError('Enter the total as a number of zero or more.')
      requestAnimationFrame(() => errorRef.current?.focus())
      return
    }
    onSave(number)
  }

  return (
    <form className="habit-form" onSubmit={handleSubmit} noValidate>
      <p className="form-description"><strong>{habit.name}</strong></p>
      <p className="target-description">Normal target: {progress.target} {progress.unit}.{progress.busyDayTarget !== null && ` Busy-day target: ${progress.busyDayTarget} ${progress.unit}.`}</p>
      <label htmlFor="progress-amount">{dated ? 'Total for this date' : "Today's total"} ({progress.unit})</label>
      <input
        id="progress-amount"
        type="number"
        step="any"
        min="0"
        value={amount}
        data-autofocus
        onChange={(event) => { setAmount(event.target.value); setValidationError('') }}
        aria-invalid={Boolean(validationError)}
        aria-describedby="progress-help"
      />
      <p className="time-of-day-note" id="progress-help">{dated
        ? 'Enter the total for the displayed date, not an amount to add. Enter 0 to clear its progress.'
        : "Enter your total for today, not an amount to add. Enter 0 to clear today's progress."}</p>
      {preview && <p className={`progress-preview ${preview.completed ? 'full' : preview.busyDay ? 'busy' : ''}`} role="status">
        {preview.completed ? 'Full target met.' : preview.busyDay ? 'Busy-day target met. Normal target not yet complete.' : preview.partial ? 'Partial progress. Every bit counts.' : 'No progress recorded.'}
      </p>}
      {validationError && <p className="form-error" role="alert" ref={errorRef} tabIndex={-1}>{validationError}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="primary-button" type="submit">Save progress</button>
      </div>
    </form>
  )
}
