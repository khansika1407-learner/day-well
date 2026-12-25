import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Leaf, Minus } from 'lucide-react'
import { addLocalDays, formatLocalDate, getWeekStart } from '../utils/dates.js'
import { weekdays } from '../utils/schedules.js'
import { getWeeklyProgress } from '../utils/weeklyProgress.js'

export default function WeekView({ habits, checkIns, today, blocked, onEdit, onWeekChange, loading = false, loadError = false }) {
  const [selectedWeek, setSelectedWeek] = useState(null)
  const currentWeek = getWeekStart(today.date)
  const start = selectedWeek ?? currentWeek
  const earliest = getWeekStart(habits.map((habit) => habit.startDate).sort()[0] ?? today.date)
  const { dates, rows, summary } = getWeeklyProgress(habits, checkIns, start, today.date)
  const dateOptions = { month: 'short', day: 'numeric', year: 'numeric' }
  const label = `${formatLocalDate(start, dateOptions)} - ${formatLocalDate(dates[6], dateOptions)}`

  function chooseWeek(value) {
    setSelectedWeek(value)
    onWeekChange?.(value)
  }

  return (
    <div className="weekly-view">
      <div className="week-heading">
        <div>
          <h2 id="week-heading">{label}</h2>
          <p>Monday to Sunday, in {today.timeZone.replaceAll('_', ' ')}.</p>
        </div>
        <div className="week-navigation" role="group" aria-label="Choose a week">
          <button className="icon-button" aria-label="Previous week" disabled={blocked || start <= earliest} onClick={() => chooseWeek(addLocalDays(start, -7))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button className="secondary-button" disabled={blocked || start === currentWeek} onClick={() => chooseWeek(null)}>This week</button>
          <button className="icon-button" aria-label="Next week" disabled={blocked || start >= currentWeek} onClick={() => chooseWeek(addLocalDays(start, 7))}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {loading ? <p className="account-loading" role="status">{loadError ? 'Refresh account to load this week.' : 'Loading this week from your account...'}</p> : <><section className="weekly-summary" aria-labelledby="weekly-summary-heading">
        <h2 id="weekly-summary-heading">Weekly summary</h2>
        <dl>
          <div><dt>Full completions</dt><dd>{summary.completed}<span> / {summary.expected}</span></dd></div>
          <div><dt>Busy-day wins</dt><dd>{summary.busyDay}</dd></div>
          <div><dt>Partial progress</dt><dd>{summary.partial}</dd></div>
          <div><dt>Not recorded</dt><dd>{summary.unrecorded}</dd></div>
        </dl>
        <p>Scheduled days through today only; future dates are excluded. Today may still be in progress. Archived habits retain their past records.</p>
      </section>
      {rows.some((row) => row.weekly) && <section className="weekly-goals" aria-labelledby="weekly-goals-heading">
        <h2 id="weekly-goals-heading">Flexible weekly goals</h2>
        <p>These goals are separate from the fixed-day summary above. Open days are choices, not daily requirements. Busy-day wins do not count as full completed days.</p>
        <ul>{rows.filter((row) => row.weekly).map(({ habit, weekly }) => <li key={habit.id}>
          <strong>{habit.name}</strong>
          <span>{weekly.paused ? 'Paused this week; no goal due.' : `${weekly.completed} / ${weekly.target} completed days`}</span>
          {!weekly.paused && <span>{weekly.met ? 'Weekly goal met' : weekly.ended ? 'Weekly goal not met' : `${weekly.remaining} more days to go`}</span>}
          {!weekly.paused && weekly.target < weekly.plannedTarget && <span>Short week: adjusted from {weekly.plannedTarget} days.</span>}
          {(weekly.busyDay > 0 || weekly.partial > 0) && <span>{weekly.busyDay} busy-day wins; {weekly.partial} partial days</span>}
        </li>)}</ul>
      </section>}
      {rows.length ? <>
        <p className="tracking-note">Select a past or current scheduled day to correct its check-in. Scroll across the grid on smaller screens.</p>
        <div className="week-grid-scroll" role="region" aria-label="Weekly habit grid" tabIndex={0}>
          <table className="week-table">
            <caption className="sr-only">Habit check-ins for {label}</caption>
            <thead>
              <tr>
                <th scope="col">Habit</th>
                {dates.map((date, index) => <th scope="col" className={date === today.date ? 'is-today' : ''} key={date}>
                  <span>{weekdays[index].short}</span>
                  <time dateTime={date}>{Number(date.slice(8))}</time>
                  {date === today.date && <small>Today</small>}
                </th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ habit, days, weekly }) => <tr key={habit.id}>
                <th scope="row">
                  <span className="week-habit-name">{habit.name}</span>
                  <span className="week-habit-detail">{weekly?.paused ? 'Paused this week' : weekly ? `${weekly.target} days this week` : habit.tracking === 'quantity' ? habit.unit : 'Check-off'}{habit.archived ? ' · Archived' : ''}</span>
                </th>
                {days.map(({ date, progress, status, available, future, paused }) => {
                  const recorded = available && !future && (progress.completed || progress.busyDay || progress.partial)
                  const state = paused ? 'paused' : !available || future ? 'inactive' : progress.completed ? 'complete'
                    : progress.busyDay ? 'busy' : progress.partial ? 'partial' : 'empty'
                  return <td className={date === today.date ? 'is-today' : ''} key={date}>
                    <button
                      className={`week-cell ${state}`}
                      disabled={blocked || !available || future}
                      aria-label={`${habit.name} on ${date}: ${weekly && available && !recorded && !future ? 'Open flexible day' : status}`}
                      onClick={() => onEdit(habit, date)}
                    >
                      {progress.completed && recorded ? <Check size={18} aria-hidden="true" />
                        : progress.busyDay && recorded ? <Leaf size={17} aria-hidden="true" />
                          : <Minus size={16} aria-hidden="true" />}
                      <span>{recorded && progress.quantity ? `${progress.amount} ${progress.unit}`
                        : recorded ? 'Done' : paused ? 'Paused' : future && available ? 'Upcoming' : !available ? '-' : weekly ? 'Open day' : date === today.date ? 'To do' : 'No record'}</span>
                    </button>
                  </td>
                })}
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="week-legend"><span>Green: full completion</span><span>Amber: busy-day target met</span><span>Partial amounts stay separate</span><span>Paused dates are neither successes nor failures</span></p>
      </> : <div className="empty-state">
        <h3>No habits scheduled for this week.</h3>
        <p>{habits.length ? 'Try another week, or add a new habit to your routine.' : 'Create your first habit to start building your weekly view.'}</p>
      </div>}</>}
    </div>
  )
}
