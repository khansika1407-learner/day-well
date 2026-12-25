import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../utils/api.js'

export default function DataControls({ user, data, timeZone, onDelete, onSessionEnded, onBusyChange }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const exportingRef = useRef(false)
  const deletingRef = useRef(false)
  const exportRequest = useRef(null)
  useEffect(() => () => exportRequest.current?.abort(), [])

  async function download() {
    if (exportingRef.current) return
    exportingRef.current = true
    const controller = new AbortController()
    exportRequest.current = controller
    setExporting(true)
    setError('')
    try {
      const exported = user ? await apiRequest('/account/export', { accountId: user.id, timeZone: user.timeZone, signal: controller.signal })
        : {
          format: 'daywell-export', version: 1, storage: 'browser', exportedAt: new Date().toISOString(), timeZone,
          timeZoneOverride: data.timeZone ?? null, habits: data.habits, checkIns: data.checkIns, reviews: data.reviews ?? [],
        }
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `daywell-${user ? 'account' : 'browser'}-export.json`
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Export downloaded. Store the file somewhere private.')
    } catch (problem) {
      if (controller.signal.aborted) return
      if (problem.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(problem.code)) onSessionEnded?.(problem.message)
      else setError(problem.message)
    } finally { exportingRef.current = false; setExporting(false) }
  }

  async function remove(event) {
    event.preventDefault()
    if (confirmation !== 'DELETE' || !password || deletingRef.current) return
    deletingRef.current = true
    onBusyChange(true)
    setDeleting(true)
    setError('')
    try { await onDelete({ password, confirmation }) } catch (problem) { setError(problem.message) }
    finally { deletingRef.current = false; setDeleting(false); onBusyChange(false) }
  }

  return <div className="data-controls">
    <h3>Download your data</h3>
    <p>Export all habits, dated progress, schedules, pauses, and saved weekly resets from {user ? 'this account' : 'Browser-only mode'} as JSON.
      The file can include private notes. It excludes passwords, tokens, and sessions. Nothing is sent to AI.</p>
    <p>This is a data download, not an import or automatic cloud backup. Keep the file private.</p>
    <button className="secondary-button" type="button" disabled={exporting || deleting || data.storageBlocked}
      onClick={download}>{exporting ? 'Preparing export...' : 'Download JSON export'}</button>
    {user && <form className="habit-form account-delete-form" onSubmit={remove}>
      <h3>Delete this account permanently</h3>
      <p>This deletes this account&apos;s habits, check-ins, saved resets, and all sessions. It cannot be undone.
        Browser-only data is separate and will not be deleted. Export first if you need a copy.</p>
      <label htmlFor="delete-account-password">Current password</label>
      <input id="delete-account-password" type="password" autoComplete="current-password" required
        value={password} onChange={(event) => setPassword(event.target.value)} disabled={deleting} />
      <label htmlFor="delete-account-confirmation">Type DELETE to confirm</label>
      <input id="delete-account-confirmation" required value={confirmation}
        onChange={(event) => setConfirmation(event.target.value)} disabled={deleting} autoComplete="off" />
      <button className="danger-button" type="submit" disabled={deleting || exporting || confirmation !== 'DELETE' || !password}>
        {deleting ? 'Deleting account...' : 'Delete my account permanently'}
      </button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}
