export function userDate(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const value = (type) => parts.find((part) => part.type === type).value
  return `${value('year')}-${value('month')}-${value('day')}`
}

export function databaseDate(date) {
  return new Date(`${date}T00:00:00.000Z`)
}

export function dateString(date) {
  return date.toISOString().slice(0, 10)
}
