import { useCallback, useEffect, useState } from 'react'
import { getTrackingDay } from '../utils/dates.js'

export function useToday(timeZone) {
  const [today, setToday] = useState(() => getTrackingDay(timeZone))

  const refreshToday = useCallback(() => {
    const next = getTrackingDay(timeZone)
    setToday((current) => current.date === next.date && current.timeZone === next.timeZone ? current : next)
  }, [timeZone])

  useEffect(() => {
    let timer

    function updateDay() {
      refreshToday()
      clearTimeout(timer)
      timer = setTimeout(updateDay, 60_000 - (Date.now() % 60_000) + 25)
    }

    updateDay()
    window.addEventListener('focus', updateDay)
    document.addEventListener('visibilitychange', updateDay)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', updateDay)
      document.removeEventListener('visibilitychange', updateDay)
    }
  }, [refreshToday])

  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  return { today: today.timeZone === zone ? today : getTrackingDay(timeZone), refreshToday }
}
