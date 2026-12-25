import { HttpError } from './validation.js'

export function timeZoneChanged() {
  return new HttpError(409, 'Your account time zone changed. Reload your account before continuing.', 'TIME_ZONE_CHANGED')
}

export async function lockAccountCalendar(transaction, request) {
  const [account] = await transaction.$queryRaw`SELECT "timeZone" FROM "User" WHERE "id" = ${request.account.id}::uuid FOR SHARE`
  if (!account || account.timeZone !== request.account.timeZone) throw timeZoneChanged()
}
