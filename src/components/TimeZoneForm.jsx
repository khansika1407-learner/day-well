import { useState } from 'react'
import { getTrackingDate } from '../utils/dates.js'
import { getTimeZoneOptions, isTimeZone } from '../utils/timeZones.js'

export default function TimeZoneForm({ value, account, onSave, storageError }) {
  const [selected, setSelected] = useState(value ?? '')
  const [review, setReview] = useState(null)
  const [error, setError] = useState('')
  const options = getTimeZoneOptions(value)
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const currentZone = value ?? deviceZone
  const nextZone = selected || deviceZone

  async function submit(event) {
    event.preventDefault()
    setError('')
    if ((!selected && account) || !isTimeZone(nextZone)) {
      setError('Choose a valid tracking time zone.')
      return
    }
    const now = new Date()
    const dates = { current: getTrackingDate(currentZone, now), next: getTrackingDate(nextZone, now) }
    if (!review) {
      setReview({ ...dates, currentZone, nextZone })
      return
    }
    if (review.current !== dates.current || review.next !== dates.next
      || review.currentZone !== currentZone || review.nextZone !== nextZone) {
      setReview(null)
      setError('The date or device time zone changed. Preview the change again before confirming.')
      return
    }
    try { await onSave(selected || null) } catch (problem) { setError(problem.message) }
  }

  return <form className="habit-form" onSubmit={submit} noValidate>
    <p className="form-description">{account
      ? 'This setting belongs to your account and applies across devices.'
      : 'This setting belongs to Browser-only mode on this site. It does not change account settings.'}</p>
    <label htmlFor="tracking-time-zone">Tracking time zone</label>
    <select id="tracking-time-zone" value={selected} data-autofocus onChange={(event) => {
      setSelected(event.target.value)
      setReview(null)
      setError('')
    }}>
      {!account && <option value="">Automatic · device time zone ({deviceZone})</option>}
      {options.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
    </select>
    <p className="time-of-day-note">Your time zone determines today, midnight, and the current Monday-to-Sunday week. Saved check-ins, schedule changes, and pause dates are never moved or renamed.</p>
    {review && <section className="time-zone-preview" aria-labelledby="zone-preview-heading">
      <h3 id="zone-preview-heading">Review time-zone change</h3>
      <p>Current zone: <strong>{review.currentZone}</strong></p>
      <p>Current today: <strong>{review.current}</strong></p>
      <p>New zone: <strong>{review.nextZone}</strong></p>
      <p>New today: <strong>{review.next}</strong></p>
      <p>This applies immediately after confirmation. The date or week may change. Existing records ahead of the new today stay saved but are read-only until their date arrives.</p>
    </section>}
    {(error || storageError) && <p className="form-error" role="alert">{error || storageError}</p>}
    <div className="dialog-actions">
      {review && <button className="secondary-button" type="button" onClick={() => setReview(null)}>Back</button>}
      <button className="primary-button" type="submit" disabled={selected === (value ?? '')}>
        {review ? 'Confirm time-zone change' : 'Preview change'}
      </button>
    </div>
  </form>
}
