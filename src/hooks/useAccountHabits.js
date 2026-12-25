import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest, readPages } from '../utils/api.js'
import { addLocalDays, getWeekStart } from '../utils/dates.js'

export function useAccountHabits(user, today, onSessionEnded) {
  const [week, setWeek] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState({ habits: [], checkIns: [], loading: true, saving: false, blocked: false, error: '' })
  const mounted = useRef(false)
  const writing = useRef(false)
  const reading = useRef(false)
  const reloadAfterWrite = useRef(false)
  const currentWeek = getWeekStart(today.date)
  const selectedWeek = week ?? currentWeek

  const handleSessionError = useCallback((error) => {
    if (error.status === 401 || ['ACCOUNT_CHANGED', 'TIME_ZONE_CHANGED'].includes(error.code)) {
      onSessionEnded(error.message)
      return true
    }
    return false
  }, [onSessionEnded])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      if (writing.current) {
        reloadAfterWrite.current = true
        return
      }
      reading.current = true
      setState((current) => ({ ...current, loading: true, error: '' }))
      try {
        const options = { accountId: user.id, timeZone: user.timeZone, signal: controller.signal }
        const habits = await readPages('/habits', 'habits', options)
        const starts = [...new Set([currentWeek, selectedWeek])]
        const records = await Promise.all(starts.map((from) => readPages(
          `/check-ins?from=${from}&to=${addLocalDays(from, 6)}`, 'checkIns', options,
        )))
        if (!controller.signal.aborted) {
          setState({ habits, checkIns: records.flat(), loading: false, saving: false, blocked: false, error: '' })
        }
      } catch (error) {
        if (controller.signal.aborted || handleSessionError(error)) return
        setState((current) => ({ ...current, loading: false, blocked: true, error: `${error.message} Refresh account before making changes.` }))
      } finally { if (!controller.signal.aborted) reading.current = false }
    }
    load()
    return () => { controller.abort(); reading.current = false }
  }, [user.id, user.timeZone, currentWeek, selectedWeek, reloadKey, today.date, handleSessionError])

  async function write(path, { method, body, habit, remove = false, reset = false }) {
    if (writing.current || reading.current || state.loading || state.blocked) return false
    writing.current = true
    setState((current) => ({ ...current, saving: true, error: '' }))
    try {
      const result = await apiRequest(path, { method, body, accountId: user.id, timeZone: user.timeZone, revision: habit?.revision })
      if (!mounted.current) return false
      setState((current) => {
        if (reset) return {
          ...current, habits: result.habit ? current.habits.map((item) => item.id === result.habit.id ? result.habit : item) : current.habits,
          resetVersion: (current.resetVersion ?? 0) + 1, saving: false, error: '',
        }
        const habits = remove ? current.habits.filter((item) => item.id !== habit.id)
          : habit ? current.habits.map((item) => item.id === result.habit.id ? result.habit : item)
            : [...current.habits, result.habit]
        let checkIns = remove ? current.checkIns.filter((entry) => entry.habitId !== habit.id) : current.checkIns
        if (result && Object.hasOwn(result, 'checkIn')) {
          const date = path.split('/').at(-1)
          checkIns = checkIns.filter((entry) => entry.habitId !== habit.id || entry.date !== date)
          if (result.checkIn) checkIns = [...checkIns, result.checkIn]
        }
        return { ...current, habits, checkIns, saving: false, error: '' }
      })
      return true
    } catch (error) {
      if (!mounted.current || handleSessionError(error)) return false
      const blocked = !error.status || [404, 412].includes(error.status) || error.code === 'CALENDAR_CHANGED' || error.status >= 500
      setState((current) => ({
        ...current, saving: false, blocked,
        error: `${error.message}${blocked ? ' Refresh account before retrying; the last request may already have reached the server.' : ''}`,
      }))
      return false
    } finally {
      writing.current = false
      if (mounted.current && reloadAfterWrite.current) {
        reloadAfterWrite.current = false
        setReloadKey((key) => key + 1)
      }
    }
  }

  function valuesForApi(values) {
    return values.tracking === 'quantity' ? values : { ...values, unit: null, target: null, busyDayTarget: null }
  }

  return {
    habits: state.habits, checkIns: state.checkIns, storageError: state.error,
    storageBlocked: state.loading || state.saving || state.blocked,
    loading: state.loading, saving: state.saving, needsReload: state.blocked,
    selectWeek: setWeek,
    resetVersion: state.resetVersion ?? 0,
    saveReset: (body) => write('/weekly-reset', { method: 'PUT', body, reset: true }),
    reload: () => { if (!writing.current) setReloadKey((key) => key + 1) },
    createHabit: (values) => write('/habits', { method: 'POST', body: valuesForApi(values) }),
    updateHabit: (habit, values) => write(`/habits/${habit.id}`, { method: 'PATCH', body: valuesForApi(values), habit }),
    archiveHabit: (habit) => write(`/habits/${habit.id}/archive`, { method: 'PATCH', body: { archived: !habit.archived }, habit }),
    planPause: (habit, values) => write(`/habits/${habit.id}/pauses`, { method: 'POST', body: values, habit }),
    endPause: (habit, startDate) => write(`/habits/${habit.id}/pauses/${startDate}`, { method: 'PATCH', body: {}, habit }),
    deleteHabit: (habit) => write(`/habits/${habit.id}`, { method: 'DELETE', habit, remove: true }),
    setHabitCompletion: (habit, completed, date) => write(`/habits/${habit.id}/check-ins/${date}`, { method: 'PUT', body: { completed }, habit }),
    setHabitAmount: (habit, amount, date) => write(`/habits/${habit.id}/check-ins/${date}`, { method: 'PUT', body: { amount }, habit }),
  }
}
