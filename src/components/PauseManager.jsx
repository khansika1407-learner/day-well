import { useState } from 'react'
import { addLocalDays } from '../utils/dates.js'
import { getPauseMinimumDate, getPauseResumeDate, pauseNeedsWholeWeeks, planHabitPause } from '../utils/pauses.js'

export default function PauseManager({ habit, today, onPlan, onEnd, storageError }) {
  const minimum = getPauseMinimumDate(habit, today)
  const [startDate, setStartDate] = useState(minimum)
  const [endDate, setEndDate] = useState(() => pauseNeedsWholeWeeks(habit, { startDate: minimum, endDate: minimum })
    ? addLocalDays(minimum, 6) : minimum)
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    try { planHabitPause(habit, { startDate, endDate }, today) } catch (problem) {
      setError(problem.message)
      return
    }
    setError('')
    onPlan({ startDate, endDate })
  }

  return <div className="pause-manager">
    <p className="time-of-day-note">Take a dated break from <strong>{habit.name}</strong>. Both dates are included. Usual scheduling resumes after the end date, unless another pause applies. Paused dates are not successes or failures.</p>
    <p className="time-of-day-note">Daily/weekday pauses start tomorrow or later. Weekly pauses cover complete Monday-to-Sunday weeks, starting next Monday or later. Today and past dates stay unchanged.</p>
    {(habit.pauses ?? []).length > 0 && <section aria-labelledby="pause-history-heading">
      <h3 id="pause-history-heading">Your planned breaks</h3>
      <ul className="pause-list">{[...habit.pauses].reverse().map((pause) => {
        const future = pause.startDate > today
        const resume = getPauseResumeDate(habit, pause, today)
        const canEnd = future || pause.endDate >= resume
        return <li key={pause.startDate}>
          <strong>{pause.startDate} to {pause.endDate}</strong>
          <span>{future ? 'Upcoming' : pause.endDate < today ? 'Past pause · kept in history' : 'Paused now'}</span>
          {canEnd && <button className="secondary-button"
            aria-label={`${future ? 'Cancel' : 'End'} pause starting ${pause.startDate}${future ? '' : ' early'}`}
            onClick={() => onEnd(pause.startDate)}>
            {future ? 'Cancel pause' : `Resume from ${resume}`}
          </button>}
        </li>
      })}</ul>
    </section>}
    {habit.archived ? <p className="tracking-note">Restore this habit before planning another pause. Existing breaks are kept.</p> : <form className="habit-form" onSubmit={submit} noValidate>
      <h3>Plan a pause</h3>
      <label htmlFor="pause-start">Pause from</label>
      <input id="pause-start" type="date" min={minimum} max="9999-12-31" required data-autofocus value={startDate} onChange={(event) => {
        setStartDate(event.target.value)
        setError('')
      }} />
      <label htmlFor="pause-end">Through (last paused day)</label>
      <input id="pause-end" type="date" min={startDate || minimum} max="9999-12-31" required value={endDate} onChange={(event) => {
        setEndDate(event.target.value)
        setError('')
      }} />
      <p className="schedule-note">Overlapping pauses are not allowed. Cancel future pauses or end an ongoing break prospectively; completed pause dates remain in history.</p>
      <button className="primary-button" type="submit">Save pause</button>
    </form>}
    {(error || storageError) && <p className="form-error" role="alert">{error || storageError}</p>}
  </div>
}
