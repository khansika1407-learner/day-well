export function isTimeZone(value) {
  if (typeof value !== 'string' || value.length > 100 || /^[+-]/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export function getTimeZoneOptions(current) {
  const supported = typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : ['America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris',
        'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland']
  return [...new Set(['UTC', current, Intl.DateTimeFormat().resolvedOptions().timeZone, ...supported])]
    .filter(isTimeZone).sort()
}
