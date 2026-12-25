import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../utils/api.js'
import { getResetSummary } from '../utils/insights.js'
import { buildResetPlan } from '../utils/weeklyReset.js'
import { getNextLocalDate } from '../utils/dates.js'
import { getQuantityTargets } from '../utils/habitProgress.js'
import { everyDay, getHabitSchedule, getScheduleEditDate, weekdays } from '../utils/schedules.js'
import WeeklyAiReport from './WeeklyAiReport.jsx'
import { getReportTotals } from '../utils/reportTotals.js'

function ResetEditor({ report, habits, checkIns, blocked, onSave }) {
  const [note, setNote] = useState(report.review?.note ?? '')
  const [choice, setChoice] = useState(null)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const active = habits.filter((habit) => !habit.archived)
  const habit = active.find((habit) => habit.id === choice?.habitId)
  const schedule = habit ? getHabitSchedule(habit, getScheduleEditDate(habit, {}, report.date)) : null
  const kinds = habit ? [
    ...(habit.tracking === 'quantity' ? ['quantity'] : []),
    schedule.weeklyTarget !== null ? 'weekly' : 'weekdays',
  ] : []

  function choose(id) {
    const habit = active.find((habit) => habit.id === id)
    if (!habit) setChoice(null)
    else {
      const schedule = getHabitSchedule(habit, getScheduleEditDate(habit, {}, report.date))
      const targets = getQuantityTargets(habit, getNextLocalDate(report.date))
      setChoice({
        habitId: id, revision: habit.revision ?? 0,
        kind: schedule.weeklyTarget !== null ? 'weekly' : habit.tracking === 'quantity' ? 'quantity' : 'weekdays',
        weeklyTarget: String(schedule.weeklyTarget ?? 3), weekdays: [...schedule.weekdays],
        target: String(targets.target ?? ''), busyDayTarget: targets.busyDayTarget == null ? '' : String(targets.busyDayTarget),
      })
    }
    setPreview(null)
    setError('')
  }

  function update(key, value) {
    setChoice((current) => ({ ...current, [key]: value }))
    setPreview(null)
    setError('')
  }

  function review(event) {
    event.preventDefault()
    try {
      let adjustment = null
      let snapshot = null
      if (choice) {
        const identity = { habitId: choice.habitId, revision: choice.revision, kind: choice.kind }
        adjustment = choice.kind === 'quantity'
          ? { ...identity, target: choice.target.trim() ? Number(choice.target) : NaN, busyDayTarget: choice.busyDayTarget.trim() ? Number(choice.busyDayTarget) : null }
          : choice.kind === 'weekly' ? { ...identity, weeklyTarget: Number(choice.weeklyTarget) }
            : { ...identity, weekdays: choice.weekdays }
        snapshot = buildResetPlan(habit, adjustment, report.date,
          habit?.hasHistory || checkIns.some((entry) => entry.habitId === habit?.id)).snapshot
      }
      setPreview({
        body: { date: report.date, expectedRevision: report.review?.revision ?? null, note: note.trim(), adjustment },
        snapshot,
      })
      setError('')
    } catch (problem) { setError(problem.message) }
  }

  return <form className="habit-form reset-form" onSubmit={review} noValidate>
    <fieldset disabled={blocked}>
      <legend>Your next small step</legend>
      <label htmlFor="reset-note">What got in the way? <span>(optional, private)</span></label>
      <textarea id="reset-note" rows={3} maxLength={1000} value={note} onChange={(event) => {
        setNote(event.target.value); setPreview(null); setError('')
      }} placeholder="For example: a busy timetable, travel, or a target that felt too big." />
      <p className="time-of-day-note">Saved only in your selected storage mode. No AI service receives this note.</p>
      <label htmlFor="reset-habit">Routine adjustment</label>
      <select id="reset-habit" value={choice?.habitId ?? ''} onChange={(event) => choose(event.target.value)}>
        <option value="">Keep my routine (no additional adjustment)</option>
        {active.map((habit) => <option key={habit.id} value={habit.id}>{habit.name}</option>)}
      </select>
      {choice && <>
        <label htmlFor="reset-kind">Adjust one thing</label>
        <select id="reset-kind" value={choice.kind} onChange={(event) => update('kind', event.target.value)}>
          {kinds.map((kind) => <option key={kind} value={kind}>{kind === 'quantity' ? 'Quantity targets' : kind === 'weekly' ? 'Days per week' : 'Scheduled weekdays'}</option>)}
        </select>
        {choice.kind === 'quantity' ? <>
          <label htmlFor="reset-target">New normal target ({habit.unit})</label>
          <input id="reset-target" type="number" step="any" min="0" value={choice.target} onChange={(event) => update('target', event.target.value)} />
          <label htmlFor="reset-busy">New busy-day target (optional)</label>
          <input id="reset-busy" type="number" step="any" min="0" value={choice.busyDayTarget} onChange={(event) => update('busyDayTarget', event.target.value)} />
        </> : choice.kind === 'weekly' ? <>
          <label htmlFor="reset-weekly">New days per week</label>
          <input id="reset-weekly" type="number" min="1" max="7" step="1" value={choice.weeklyTarget} onChange={(event) => update('weeklyTarget', event.target.value)} />
        </> : <fieldset><legend>New weekdays</legend><div className="weekday-options">
          {weekdays.map((day) => <label key={day.value}><input type="checkbox" aria-label={day.label}
            checked={choice.weekdays.includes(day.value)} onChange={(event) => update('weekdays',
              event.target.checked ? everyDay.filter((value) => value === day.value || choice.weekdays.includes(value))
                : choice.weekdays.filter((value) => value !== day.value))} /><span>{day.short}</span></label>)}
        </div></fieldset>}
      </>}
      <p className="time-of-day-note">Choose one manageable adjustment or keep what already works. Existing prospective schedule and target rules still apply.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit">Preview weekly reset</button>
      {preview && <section className="time-zone-preview" aria-labelledby="reset-preview-heading">
        <h3 id="reset-preview-heading">Review your weekly reset</h3>
        <p>Review period: {report.summary.from} to {report.summary.through}. Today is still in progress.</p>
        <p>Note: {preview.body.note || 'No note.'}</p>
        {preview.snapshot ? <><p><strong>{preview.snapshot.habitName}</strong>: {preview.snapshot.description}</p>
          <p>Effective from {preview.snapshot.effectiveDate}. Historical rules and records stay unchanged.</p></>
          : <p>No additional habit adjustment will be made.</p>}
        <p>This updates one saved reset for the week starting {report.summary.weekStart}. Nothing changes until you confirm.</p>
        <button className="primary-button" type="button" onClick={() => onSave(preview.body)}>Confirm weekly reset</button>
        <button className="text-button" type="button" onClick={() => setPreview(null)}>Back to editing</button>
      </section>}
    </fieldset>
  </form>
}

export default function WeeklyResetView({ data, today, user, onSessionEnded, onSave }) {
  const { habits, checkIns, reviews, loading, saving, needsReload, storageBlocked, resetVersion } = data
  const [remote, setRemote] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const local = useMemo(() => {
    if (user || storageBlocked) return null
    const summary = getResetSummary(habits, checkIns, today.date)
    return {
      date: today.date, summary, review: reviews?.find((review) => review.weekStart === summary.weekStart) ?? null,
      history: (reviews ?? []).filter((review) => review.weekStart !== summary.weekStart)
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 12),
    }
  }, [user, habits, checkIns, reviews, today.date, storageBlocked])

  useEffect(() => {
    if (!user || loading || saving || needsReload) return
    const controller = new AbortController()
    async function load() {
      setRemote(null)
      try {
        const report = await apiRequest('/weekly-reset', { accountId: user.id, timeZone: user.timeZone, signal: controller.signal })
        if (controller.signal.aborted) return
        if (report.date !== today.date) throw new Error('The tracking date changed. Refresh account before reviewing.')
        setRemote({ source: habits, date: today.date, version: resetVersion, attempt, report })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(error.code)) onSessionEnded(error.message)
        else setRemote({ source: habits, date: today.date, version: resetVersion, attempt, error: error.message })
      }
    }
    load()
    return () => controller.abort()
  }, [user, habits, today.date, loading, saving, needsReload, resetVersion, attempt, onSessionEnded])

  const result = remote?.source === habits && remote.date === today.date
    && remote.version === resetVersion && remote.attempt === attempt ? remote : null
  const report = user ? result?.report : local
  if (needsReload || (!user && storageBlocked)) return <p className="tracking-note">Resolve the storage error or refresh account before reviewing.</p>
  if (loading || (user && !result)) return <p role="status">Loading your weekly review...</p>
  if (result?.error) return <div role="alert" className="storage-error"><p>{result.error}</p>
    <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry weekly review</button></div>
  if (!report) return null
  return <section className="weekly-reset-section" aria-labelledby="weekly-review-heading">
    <div className="insight-panel">
      <h2 id="weekly-review-heading">A gentle weekly reset</h2>
      <p>{report.summary.from} to {report.summary.through}, including today in progress. Tracking in {today.timeZone.replaceAll('_', ' ')}.</p>
      <p>Fixed-day full targets: <strong>{report.summary.completed} / {report.summary.expected}</strong>.
        {' '}Busy-day achievements: <strong>{report.summary.busyDay}</strong>. Partial results: <strong>{report.summary.partial}</strong>.</p>
      <p>Closed fixed-day opportunities without a record: <strong>{report.summary.closedUnrecorded}</strong>.
        {' '}Today is not counted as missed while it is still open.</p>
      <p>Flexible recorded dates in these seven days: {report.summary.weeklyCompleted} full,
        {' '}{report.summary.weeklyBusyDay} busy-day, {report.summary.weeklyPartial} partial.</p>
      {!report.summary.expected && <p>No fixed-day opportunities in this review period. That is not a failed week.</p>}
      <h3>Current calendar-week flexible goals</h3>
      <p className="tracking-note">These goals run Monday to Sunday, not over a rolling seven days.</p>
      {report.summary.weeklyGoals.length ? <ul>{report.summary.weeklyGoals.map((goal) => <li key={goal.id}>
        {goal.name}: {goal.target ? `${goal.completed} / ${goal.target} full days${goal.met ? ' (goal met)' : ''}` : 'No goal due'}.
        {' '}{goal.busyDay} busy-day and {goal.partial} partial dates.
      </li>)}</ul> : <p>No flexible weekly goals to review.</p>}
      {report.review && <div className="heatmap-detail">
        <p>This week&apos;s saved reset last reviewed {report.review.from} to {report.review.through}.</p>
        {report.review.adjustment && <p>Last confirmed adjustment: {report.review.adjustment.habitName}. {report.review.adjustment.description} Effective {report.review.adjustment.effectiveDate}.</p>}
      </div>}
      <WeeklyAiReport key={`${report.date}:${JSON.stringify(getReportTotals(report.summary))}:${Boolean(report.aiReport?.enabled)}`}
        summary={report.summary} user={user} enabled={report.aiReport?.enabled} blocked={storageBlocked}
        onSessionEnded={onSessionEnded} />
      <ResetEditor key={`${report.date}:${report.review?.revision ?? 'new'}`} report={report} habits={habits}
        checkIns={checkIns} blocked={storageBlocked} onSave={onSave} />
    </div>
    <section className="insight-panel" aria-labelledby="reset-history-heading">
      <h2 id="reset-history-heading">Recent saved resets</h2>
      <p className="tracking-note">Up to 12 other calendar weeks, read-only. Date keys stay unchanged when you change time zones.</p>
      {report.history.length ? report.history.map((review) => <details className="reset-history" key={review.weekStart}>
        <summary>Week starting {review.weekStart}</summary>
        <p>Reviewed {review.from} to {review.through}.</p><p>{review.note || 'No note.'}</p>
        {review.adjustment && <p>{review.adjustment.habitName}: {review.adjustment.description} Effective {review.adjustment.effectiveDate}.</p>}
      </details>) : <p>No earlier saved resets yet.</p>}
    </section>
  </section>
}
