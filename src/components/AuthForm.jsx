import { useRef, useState } from 'react'

export default function AuthForm({ signup, onSubmit, onSwitch }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const errorRef = useRef(null)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  async function submit(event) {
    event.preventDefault()
    setError('')
    try {
      if (Array.from(password).length < 12 || new TextEncoder().encode(password).length > 72) {
        throw new Error('Use at least 12 characters and no more than 72 UTF-8 bytes for your password.')
      }
      if (signup && password !== confirmation) throw new Error('The passwords do not match.')
      await onSubmit({ email: email.trim(), password, ...(signup ? { timeZone } : {}) }, signup)
    } catch (failure) {
      setError(failure.message)
      requestAnimationFrame(() => errorRef.current?.focus())
    }
  }

  return (
    <form className="habit-form auth-form" onSubmit={submit}>
      <p className="form-description">{signup ? 'A private space for your routine, saved to your account.' : 'Welcome back. Pick up at your own pace.'}</p>
      <p className="schedule-note">Browser-only habits stay separate. Signing in does not upload, merge, or delete them.</p>
      <label htmlFor="account-email">Email address</label>
      <input id="account-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} data-autofocus />
      <label htmlFor="account-password">Password</label>
      <input id="account-password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="password-help" />
      <p className="time-of-day-note" id="password-help">At least 12 characters; at most 72 UTF-8 bytes. Longer passwords and a password manager are welcome.</p>
      {signup && <>
        <label htmlFor="confirm-password">Confirm password</label>
        <input id="confirm-password" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        <p className="time-of-day-note">Your account will track days in <strong>{timeZone.replaceAll('_', ' ')}</strong>, your current browser time zone.</p>
      </>}
      {error && <p className="form-error" role="alert" ref={errorRef} tabIndex={-1}>{error}</p>}
      <div className="dialog-actions">
        <button className="text-button" type="button" onClick={onSwitch}>{signup ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
        <button className="primary-button" type="submit">{signup ? 'Create account' : 'Sign in'}</button>
      </div>
    </form>
  )
}
