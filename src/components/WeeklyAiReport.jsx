import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../utils/api.js'
import { getReportTotals } from '../utils/reportTotals.js'

export default function WeeklyAiReport({ summary, user, enabled, blocked, onSessionEnded }) {
  const [preview, setPreview] = useState(false)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const request = useRef(null)
  const totals = getReportTotals(summary)
  const hasData = totals.fixedDay.expected > 0 || totals.currentCalendarWeek.goals > 0
    || Object.values(totals.flexibleRecordedDates).some((count) => count > 0)

  useEffect(() => () => request.current?.abort(), [])

  async function generate() {
    if (!consent || request.current || blocked) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setReport(null)
    try {
      const result = await apiRequest('/ai/weekly-report', {
        method: 'POST', accountId: user.id, timeZone: user.timeZone, signal: controller.signal,
        body: { date: summary.date, consent: true, totals },
      })
      if (controller.signal.aborted) return
      setReport(result.report)
    } catch (problem) {
      if (controller.signal.aborted) return
      if (problem.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(problem.code)) onSessionEnded(problem.message)
      else {
        setError(problem.message)
        if (problem.code === 'AI_PREVIEW_CHANGED') { setPreview(false); setConsent(false) }
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false)
        request.current = null
      }
    }
  }

  return <section className="ai-report-panel" aria-labelledby="ai-report-heading">
    <h3 id="ai-report-heading">Optional Gemini weekly report</h3>
    <p>Let AI reflect on these totals, without changing your habits. Your normal weekly reset works without it.</p>
    {!user ? <p>Available in Account mode only. Browser-only records and notes are never sent.</p>
      : !enabled ? <p>Gemini is not configured on this server. Live generation stays disabled until a server-side API key is configured.</p>
        : !hasData ? <p>No tracking opportunities to summarise yet. Create a habit first.</p> : <>
          <p>Only aggregate counts are sent to Google Gemini—not names, notes, email, IDs, dates, time zone, or individual check-ins.</p>
          <button className="secondary-button" type="button" disabled={busy || blocked} onClick={() => {
            setPreview(true); setConsent(false); setError(''); setReport(null)
          }}>Preview Gemini report</button>
          {preview && <section className="time-zone-preview" aria-labelledby="ai-preview-heading">
            <h4 id="ai-preview-heading">Review the data sent to Gemini</h4>
            <p>This is the complete data payload. The server verifies these counts before sending them.</p>
            <pre className="ai-payload" aria-label="Aggregate totals sent to Gemini">{JSON.stringify(totals, null, 2)}</pre>
            <p>Google&apos;s data handling depends on your API plan; free-tier inputs may be used to improve its products.
              {' '}<a className="text-button" href="https://aistudio.google.com/docs/terms" target="_blank" rel="noreferrer">Google API terms</a></p>
            <p>Generation may incur charges. Three attempts per account per hour are shared with habit suggestions. No automatic retries;
              a timeout or closing this page may still incur provider usage.</p>
            <label className="ai-consent"><input type="checkbox" checked={consent} disabled={busy || blocked}
              onChange={(event) => setConsent(event.target.checked)} />I agree to send only these totals to Google Gemini.</label>
            <button type="button" className="primary-button" disabled={!consent || busy || blocked} onClick={generate}>
              {busy ? 'Generating report...' : 'Generate Gemini report'}
            </button>
          </section>}
        </>}
    {busy && <p role="status">Generating an optional report. Your tracking data will not be changed.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {report && <section className="ai-generated-report" aria-labelledby="ai-result-heading">
      <h4 id="ai-result-heading">AI-generated reflection</h4>
      <p className="tracking-note">Based on the previewed seven-day totals through {summary.date}. AI commentary may be inaccurate;
        the calculated statistics above remain authoritative. Nothing is saved or applied.</p>
      <p>{report.summary}</p>
      <ul>{report.wins.map((win, index) => <li key={index}>{win}</li>)}</ul>
      <p>{report.reflection}</p>
      <p><strong>A small option to consider:</strong> {report.nextStep}</p>
    </section>}
  </section>
}
