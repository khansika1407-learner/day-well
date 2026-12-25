import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '../utils/api.js'

const initial = { status: 'loading', user: null, error: '' }

export function useSession() {
  const [state, setState] = useState(initial)
  const current = useRef(initial)
  const generation = useRef(0)
  const channel = useRef(null)
  const changing = useRef(false)

  const commit = useCallback((next) => {
    current.current = next
    setState(next)
  }, [])

  const lock = useCallback((message = 'Your session ended or changed in another tab. Sign in again to continue.') => {
    generation.current += 1
    commit({ status: 'locked', user: null, error: message })
  }, [commit])

  const checkSession = useCallback((signal) => {
    const request = ++generation.current
    const previous = current.current
    return apiRequest('/auth/me', { signal }).then(({ user }) => {
      if (request !== generation.current) return
      if (previous.status === 'account' && previous.user.id !== user.id) return lock()
      if (previous.status === 'locked' || previous.status === 'browser') return
      commit({ status: 'account', user, error: '' })
    }, (error) => {
      if (signal?.aborted || request !== generation.current) return
      if (error.status === 401 && previous.status === 'loading') {
        commit({ status: 'browser', user: null, error: '' })
      } else if (previous.status === 'account' || previous.status === 'loading') {
        lock(error.status === 401 ? undefined : error.message)
      }
    })
  }, [commit, lock])

  useEffect(() => {
    const controller = new AbortController()
    checkSession(controller.signal)
    function checkOnReturn() {
      if (!changing.current && document.visibilityState === 'visible' && current.current.status === 'account') checkSession(controller.signal)
    }
    const messages = typeof BroadcastChannel === 'function' ? new BroadcastChannel('daywell-session') : null
    channel.current = messages
    if (messages) {
      messages.onmessage = () => {
        if (current.current.status === 'account') lock()
      }
    }
    window.addEventListener('focus', checkOnReturn)
    document.addEventListener('visibilitychange', checkOnReturn)
    return () => {
      generation.current += 1
      controller.abort()
      messages?.close()
      window.removeEventListener('focus', checkOnReturn)
      document.removeEventListener('visibilitychange', checkOnReturn)
    }
  }, [checkSession, lock])

  async function authenticate(values, signup) {
    const request = ++generation.current
    changing.current = true
    try {
      const { user } = await apiRequest(signup ? '/auth/signup' : '/auth/login', { method: 'POST', body: values })
      if (request !== generation.current) return false
      commit({ status: 'account', user, error: '' })
      channel.current?.postMessage('changed')
      return true
    } finally { changing.current = false }
  }

  async function logout() {
    const accountId = current.current.user?.id
    if (!accountId) return false
    generation.current += 1
    changing.current = true
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: {}, accountId })
      commit({ status: 'browser', user: null, error: '' })
      channel.current?.postMessage('changed')
      return true
    } catch (error) {
      lock(error.status === 401 ? 'Your session has ended. Sign in again or return to Browser-only mode.'
        : 'Sign-out could not be confirmed. Account data is hidden; retry sign-in and sign out when the connection returns.')
      return false
    } finally { changing.current = false }
  }

  async function deleteAccount(values) {
    const accountId = current.current.user?.id
    if (!accountId || changing.current) return false
    generation.current += 1
    changing.current = true
    try {
      await apiRequest('/auth/account', { method: 'DELETE', body: values, accountId })
      commit({ status: 'browser', user: null, error: '' })
      channel.current?.postMessage('changed')
      return true
    } catch (error) {
      if (!error.status || error.status >= 500 || error.status === 401 || error.code === 'ACCOUNT_CHANGED') {
        lock('Account deletion could not be confirmed. Data is hidden. Sign in to verify the account; no automatic retry was made.')
        return false
      }
      throw error
    } finally { changing.current = false }
  }

  async function changeTimeZone(timeZone) {
    const user = current.current.user
    if (!user || changing.current) return false
    const request = ++generation.current
    changing.current = true
    try {
      const result = await apiRequest('/auth/settings', {
        method: 'PATCH', accountId: user.id, timeZone: user.timeZone,
        body: { timeZone, expectedTimeZone: user.timeZone },
      })
      if (request !== generation.current) return false
      commit({ status: 'account', user: result.user, error: '' })
      channel.current?.postMessage('changed')
      return true
    } catch (error) {
      if (request !== generation.current) return false
      if ([400, 403, 415, 429].includes(error.status)) throw error
      lock('The time-zone change could not be confirmed, or your account settings changed elsewhere. Account data is hidden; check your connection and sign in again to reload the saved setting.')
      return false
    } finally { changing.current = false }
  }

  function continueInBrowser() {
    generation.current += 1
    commit({ status: 'browser', user: null, error: '' })
  }

  function retry() {
    commit(initial)
    checkSession()
  }

  return { ...state, authenticate, logout, deleteAccount, lock, continueInBrowser, retry, changeTimeZone }
}
