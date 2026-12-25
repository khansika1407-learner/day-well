import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../utils/api.js'
import { getInsights } from '../utils/insights.js'
import ProgressInsights from './ProgressInsights.jsx'

function streakLabel(count, unit) {
  return `${count} ${count === 1 ? unit.slice(0, -1) : unit}`
}

export default function InsightsView({ habits, checkIns, today, user, loading, loadError, onSessionEnded }) {
  const [attempt, setAttempt] = useState(0)
  const [remote, setRemote] = useState(null)
  const local = useMemo(() => user || loadError ? null : getInsights(habits, checkIns, today.date),
    [user, habits, checkIns, today.date, loadError])

  useEffect(() => {
    if (!user || loading || loadError) return
    const controller = new AbortController()
    async function load() {
      setRemote(null)
      try {
        const result = await apiRequest('/insights', {
          accountId: user.id, timeZone: user.timeZone, signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (result.date !== today.date) throw new Error('The tracking date changed. Refresh account to reload the calendar.')
        setRemote({ source: habits, date: today.date, attempt, rows: result.streaks, report: result })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(error.code)) {
          onSessionEnded(error.message)
          return
        }
        setRemote({ source: habits, date: today.date, attempt, error: error.message })
      }
    }
    load()
    return () => controller.abort()
  }, [user, habits, today.date, loading, loadError, attempt, onSessionEnded])

  const result = remote?.source === habits && remote.date === today.date && remote.attempt === attempt ? remote : null
  const rows = user ? result?.rows : local?.streaks
  const report = !loading && !loadError ? user ? result?.report : local : null

  return <><section className="insights-section" aria-labelledby="streaks-heading">
    <div className="section-heading"><div>
      <h2 id="streaks-heading">Your streaks</h2>
      <p>Full targets, with room for planned breaks.</p>
    </div></div>
    <p className="tracking-note">Tracking in <strong>{today.timeZone.replaceAll('_', ' ')}</strong>.
      {' '}Daily streaks count scheduled days; flexible goals count successful weeks. Busy-day and partial results stay separate.
      Paused and archived dates neither grow nor break a streak. An unfinished today or current week stays open.</p>
    <p className="tracking-note">Changing between daily and weekly tracking starts a new streak. Previous bests stay separate because days and weeks are different units.</p>
    {loadError ? <p className="storage-error" role="alert">{user
      ? 'Refresh account before viewing streaks.'
      : 'Resolve the browser storage error before viewing streaks.'}</p>
      : loading || (user && !result) ? <p role="status" className="account-loading">Loading your complete streak history...</p>
        : result?.error ? <div className="storage-error" role="alert">
          <p>Streaks could not be loaded. {result.error}</p>
          <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry streaks</button>
        </div>
          : rows?.length ? <ul className="streak-list" aria-label="Habit streaks">
            {rows.map((row) => <li className="streak-card" key={row.id}>
              <div><h3>{row.name}</h3>{row.archived && <span className="streak-archived">Archived</span>}</div>
              <dl className="streak-stats">
                <div><dt>Current streak</dt><dd>{streakLabel(row.current.count, row.current.unit)}</dd></div>
                {['days', 'weeks'].filter((unit) => row.seen[unit] || unit === row.current.unit).map((unit) => <div key={unit}>
                  <dt>Longest {unit === 'days' ? 'daily' : 'weekly'} streak</dt>
                  <dd>{streakLabel(row.longest[unit], unit)}</dd>
                </div>)}
              </dl>
              {!row.hasOpportunities && <p className="tracking-note">No scheduled opportunities yet. There is no completed history to measure.</p>}
            </li>)}
          </ul> : <div className="empty-state"><h3>Your story is just beginning.</h3>
            <p>Create a habit and record progress to start building your streak history.</p>
            <a className="secondary-button" href="#habits">Go to My habits</a>
          </div>}
  </section>{report && <ProgressInsights report={report} />}</>
}
