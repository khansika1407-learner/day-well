export function getLocalDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function addLocalDays(date, days) {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + days)
  return getLocalDate(next)
}

export function getNextLocalDate(date) {
  return addLocalDays(date, 1)
}

export function getWeekStart(date) {
  const weekday = new Date(`${date}T12:00:00`).getDay()
  return addLocalDays(date, -((weekday + 6) % 7))
}

export function formatLocalDate(date, options) {
  return new Intl.DateTimeFormat(undefined, options).format(new Date(`${date}T12:00:00`))
}

export function getLocalDay() {
  const now = new Date()
  return {
    date: getLocalDate(now),
    label: new Intl.DateTimeFormat(undefined, {
      weekday: 'long', month: 'long', day: 'numeric',
    }).format(now),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}

export function getTrackingDate(timeZone, date = new Date()) {
  if (!timeZone) return getLocalDate(date)
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((value) => value.type === type).value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function getTrackingDay(timeZone) {
  if (!timeZone) return getLocalDay()
  const now = new Date()
  return {
    date: getTrackingDate(timeZone, now), timeZone,
    label: new Intl.DateTimeFormat(undefined, { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(now),
  }
}
