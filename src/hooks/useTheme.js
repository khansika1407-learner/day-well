import { useEffect, useState } from 'react'

const key = 'daywell.theme.v1'

function readTheme() {
  try { return localStorage.getItem(key) === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export function useTheme() {
  const [theme, setTheme] = useState(readTheme)
  const [error, setError] = useState('')
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => {
    function sync(event) { if (event.key === key || event.key === null) setTheme(readTheme()) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    try { localStorage.setItem(key, next); setError('') } catch {
      setError('Theme changed for this visit, but this browser could not save the preference.')
    }
  }
  return { theme, toggle, error }
}
