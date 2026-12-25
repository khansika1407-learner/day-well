import { useState } from 'react'

function Metrics({ value }) {
  return <dl className="insight-metrics">
    <div><dt>Fixed-day full targets</dt><dd>{value.completed} / {value.expected}{value.rate === null ? ' (no opportunities)' : ` (${value.rate}%)`}</dd></div>
    <div><dt>Busy-day / partial</dt><dd>{value.busyDay} / {value.partial}</dd></div>
    <div><dt>Closed fixed-day opportunities without a record</dt><dd>{value.closedUnrecorded}</dd></div>
    <div><dt>Flexible full / busy-day / partial dates</dt><dd>{value.weeklyCompleted} / {value.weeklyBusyDay} / {value.weeklyPartial}</dd></div>
    <div><dt>Finished weekly goals</dt><dd>{value.weekly.met} / {value.weekly.goals}{value.weekly.rate === null ? ' (no finished goals)' : ` (${value.weekly.rate}%)`}</dd></div>
  </dl>
}

function changeLabel(value) {
  return value === null ? 'Not enough data in both completed weeks to compare.'
    : value === 0 ? 'No change in completion rate.' : `${value > 0 ? '+' : ''}${value} percentage points.`
}

export default function ProgressInsights({ report }) {
  const [selected, setSelected] = useState(null)
  const day = report.heatmap.find((item) => item.date === selected)
  const { comparison } = report
  const offset = (new Date(`${report.from}T12:00:00`).getDay() + 6) % 7
  return <>
    <section className="insight-panel" aria-labelledby="heatmap-heading">
      <h2 id="heatmap-heading">Your last 90 days</h2>
      <p className="tracking-note">{report.from} to {report.date}. Select a date for details. Today is still in progress.</p>
      <div className="heatmap-scroll" tabIndex={0} role="group" aria-label="Scrollable 90-day progress heatmap">
        <div className="heatmap-grid">
          {Array.from({ length: offset }, (_, index) => <span key={`space-${index}`} aria-hidden="true" />)}
          {report.heatmap.map((cell) => {
            const level = cell.completed > 0 ? Math.max(1, Math.ceil(cell.completed / cell.expected * 4)) : 0
            const label = `${cell.date}: ${cell.completed} of ${cell.expected} fixed-day targets fully completed; ${cell.weeklyCompleted} flexible habit completions`
            return <button type="button" className={`heatmap-day heatmap-level-${level}${cell.weeklyCompleted > 0 ? ' has-weekly-progress' : ''}`} key={cell.date}
              aria-label={label} title={label} aria-pressed={selected === cell.date}
              data-date={cell.date} onClick={() => setSelected(cell.date)} />
          })}
        </div>
      </div>
      <p className="tracking-note">Green shading shows the fixed-day full-target rate. A dot marks full flexible completions, not a daily requirement. Select a date to see busy-day and partial results. Paused, archived, and unscheduled dates are excluded.</p>
      {day && <div className="heatmap-detail" role="status">
        <strong>{day.date}</strong>: {day.completed} / {day.expected} fixed-day full targets, {day.busyDay} busy-day, {day.partial} partial.
        {' '}Flexible habits: {day.weeklyCompleted} full, {day.weeklyBusyDay} busy-day, {day.weeklyPartial} partial.
        {!day.expected && !day.weeklyCompleted && !day.weeklyBusyDay && !day.weeklyPartial && ' No fixed-day opportunities or flexible progress on this date.'}
      </div>}
    </section>
    <section className="insight-panel" aria-labelledby="comparison-heading">
      <h2 id="comparison-heading">Compare completed weeks</h2>
      <p className="tracking-note">Whole Monday-to-Sunday weeks only. The unfinished current week is not compared with a finished one.</p>
      <div className="insight-columns">
        {[comparison.previous, comparison.latest].map((week) => <div key={week.from}>
          <h3>{week.from} to {week.through}</h3><Metrics value={week} />
        </div>)}
      </div>
      <p>Fixed-day goals: {changeLabel(comparison.dailyChange)}</p>
      <p>Weekly goals: {changeLabel(comparison.weeklyChange)}</p>
    </section>
    <section className="insight-panel" aria-labelledby="summaries-heading">
      <h2 id="summaries-heading">The bigger picture</h2>
      <p className="tracking-note">Last 90 days, grouped by current categories. Daily opportunities and finished calendar-week goals stay separate. No trend is inferred from missing data.</p>
      <h3>By category</h3>
      {report.categories.length ? <ul className="summary-list" aria-label="Category summaries">
        {report.categories.map((value) => <li key={value.category}><h4>{value.category}</h4><Metrics value={value} /></li>)}
      </ul> : <p>No category history yet.</p>}
      <h3>By habit</h3>
      {report.habitSummaries.length ? <ul className="summary-list" aria-label="Per-habit summaries">
        {report.habitSummaries.map((value) => <li key={value.id}><h4>{value.name}{value.archived ? ' (archived)' : ''}</h4><Metrics value={value} /></li>)}
      </ul> : <p>Create a habit to begin a useful summary.</p>}
    </section>
  </>
}
