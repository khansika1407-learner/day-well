import { useEffect, useRef, useState } from 'react'
import { periods } from '../data/habitOptions.js'
import { apiRequest } from '../utils/api.js'

export default function HabitSuggestions({ user, blocked, onSessionEnded, onChoose }) {
  const [available, setAvailable] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [inputs, setInputs] = useState({ goal: '', period: 'Morning', difficulty: '' })
  const [preview, setPreview] = useState(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [suggestions, setSuggestions] = useState(null)
  const [error, setError] = useState('')
  const request = useRef(null)
  const accountId = user?.id
  const timeZone = user?.timeZone

  useEffect(() => {
    const controller = new AbortController()
    if (accountId) {
      apiRequest('/ai/habit-suggestions', {
        accountId, timeZone, signal: controller.signal,
      }).then((result) => {
        if (!controller.signal.aborted) { setAvailable(result.enabled); setError('') }
      }).catch((problem) => {
        if (controller.signal.aborted) return
        if (problem.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(problem.code)) onSessionEnded(problem.message)
        else setError(problem.message)
      })
    }
    return () => { controller.abort(); request.current?.abort() }
  }, [accountId, timeZone, onSessionEnded, attempt])

  function update(event) {
    const { name, value } = event.target
    setInputs((current) => ({ ...current, [name]: value }))
    setPreview(null)
    setConsent(false)
    setSuggestions(null)
    setError('')
  }

  function review(event) {
    event.preventDefault()
    const value = { goal: inputs.goal.trim(), period: inputs.period, difficulty: inputs.difficulty.trim() }
    if (value.goal.length < 3 || value.goal.length > 240 || value.difficulty.length > 300 || !periods.includes(value.period)) {
      setError('Enter a goal of 3 to 240 characters and an optional difficulty of up to 300 characters.')
      return
    }
    setPreview(value)
    setConsent(false)
    setSuggestions(null)
    setError('')
  }

  async function generate() {
    if (!preview || !consent || request.current || blocked) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setSuggestions(null)
    try {
      const result = await apiRequest('/ai/habit-suggestions', {
        method: 'POST', accountId: user.id, timeZone: user.timeZone, signal: controller.signal,
        body: { consent: true, inputs: preview },
      })
      if (!controller.signal.aborted) setSuggestions(result.suggestions)
    } catch (problem) {
      if (controller.signal.aborted) return
      if (problem.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(problem.code)) onSessionEnded(problem.message)
      else setError(problem.message)
    } finally {
      if (!controller.signal.aborted) { setBusy(false); request.current = null }
    }
  }

  return <div className="habit-suggestions">
    <p className="form-description">Optional ideas, not instructions. Nothing is saved or changed by generating or rejecting suggestions.</p>
    {!user ? <p>Available in Account mode only. Browser-only habits and notes are never sent. You can create a habit normally.</p>
      : available === false ? <p>Gemini is not configured on this server. Live suggestions stay disabled until a server-side API key is configured. You can create a habit normally.</p>
        : available === null ? error
          ? <button className="secondary-button" type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Retry availability check</button>
          : <p role="status">Checking whether suggestions are available...</p>
          : <form className="habit-form" onSubmit={review} noValidate>
            <fieldset disabled={busy || blocked}>
              <label htmlFor="suggestion-goal">Your goal</label>
              <input id="suggestion-goal" name="goal" value={inputs.goal} onChange={update} maxLength={240}
                placeholder="For example: make more time for reading" data-autofocus required />
              <label htmlFor="suggestion-period">Preferred time</label>
              <select id="suggestion-period" name="period" value={inputs.period} onChange={update}>
                {periods.map((period) => <option key={period}>{period}</option>)}
              </select>
              <label htmlFor="suggestion-difficulty">A difficulty to consider <span>(optional)</span></label>
              <textarea id="suggestion-difficulty" name="difficulty" rows={2} maxLength={300} value={inputs.difficulty}
                onChange={update} placeholder="For example: my timetable changes often" />
              <p className="time-of-day-note">These are new inputs, not your saved notes. Do not include names, contact details, secrets, or sensitive personal information.</p>
              <button className="secondary-button" type="submit">Preview suggestion inputs</button>
            </fieldset>
            {preview && <section className="time-zone-preview" aria-labelledby="suggestion-preview-heading">
              <h3 id="suggestion-preview-heading">Review the data sent to Gemini</h3>
              <p>Only these inputs are sent. Existing habits, check-ins, saved notes, account details, dates, and time zone are not attached.</p>
              <pre className="ai-payload" aria-label="Suggestion inputs sent to Gemini">{JSON.stringify(preview, null, 2)}</pre>
              <p>Google&apos;s data handling depends on your API plan; free-tier inputs may improve its products.
                {' '}<a className="text-button" href="https://aistudio.google.com/docs/terms" target="_blank" rel="noreferrer">Google API terms</a></p>
              <p>Generation may incur charges. Three attempts per account per hour are shared with weekly reports.
                No automatic retries. Closing this dialog or timing out may still incur provider usage.</p>
              <label className="ai-consent"><input type="checkbox" checked={consent} disabled={busy || blocked}
                onChange={(event) => setConsent(event.target.checked)} />I agree to send only these inputs to Google Gemini.</label>
              <button className="primary-button" type="button" disabled={!consent || busy || blocked} onClick={generate}>
                {busy ? 'Generating suggestions...' : 'Generate habit suggestions'}
              </button>
            </section>}
          </form>}
    {busy && <p role="status">Generating optional ideas. You can close this dialog; no habit will be saved.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {suggestions && <section className="suggestion-results" aria-labelledby="suggestion-results-heading">
      <h3 id="suggestion-results-heading">AI-generated habit ideas</h3>
      <p className="time-of-day-note">AI can be inaccurate. These are not medical advice. Review every detail yourself. Closing this dialog rejects all ideas without saving them.</p>
      {!suggestions.length && <p>No suitable suggestions this time. Try a general everyday goal, or create a habit normally.</p>}
      <ul className="suggestion-list" aria-label="AI habit suggestions">
        {suggestions.map((item, index) => <li key={index}>
          <h4>{item.name}</h4>
          <p>{item.description}</p>
          <p><strong>Why consider it:</strong> {item.reason}</p>
          <button type="button" className="secondary-button" disabled={blocked}
            aria-label={`Review suggestion: ${item.name}`}
            onClick={() => onChoose({ name: item.name, description: item.description, period: preview.period })}>
            Review this habit
          </button>
        </li>)}
      </ul>
    </section>}
  </div>
}
