import { useState } from 'react'

export default function CheckInForm({ habit, completed, onSave, onCancel, error }) {
  const [checked, setChecked] = useState(completed)

  return (
    <form className="habit-form" onSubmit={(event) => { event.preventDefault(); onSave(checked) }}>
      <p className="form-description"><strong>{habit.name}</strong></p>
      <label className="completion-option">
        <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} data-autofocus />
        Completed on this date
      </label>
      <p className="time-of-day-note">Uncheck to remove the saved completion for the displayed date.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="primary-button" type="submit">Save check-in</button>
      </div>
    </form>
  )
}
