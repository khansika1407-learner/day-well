export class ApiError extends Error {
  constructor(message, status = 0, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function apiRequest(path, { method = 'GET', body, accountId, timeZone, revision, signal } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (accountId) headers['X-Daywell-Account'] = accountId
  if (timeZone) headers['X-Daywell-Time-Zone'] = timeZone
  if (revision !== undefined) headers['If-Match'] = `"${revision}"`
  let response
  try {
    response = await fetch(`/api${path}`, {
      method, headers, credentials: 'include', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError('Cannot reach the account server. Check your connection and that the API is running.')
  }
  if (response.status === 204) return null
  let data
  try { data = await response.json() } catch {
    throw new ApiError('The account server returned an unreadable response. Please refresh and try again.', response.status)
  }
  if (!response.ok) throw new ApiError(data.error ?? 'This request could not be completed.', response.status, data.code)
  return data
}

export async function readPages(path, field, options) {
  const values = []
  let offset = 0
  do {
    const data = await apiRequest(`${path}${path.includes('?') ? '&' : '?'}limit=500&offset=${offset}`, options)
    if (!Array.isArray(data[field]) || (data.hasMore && (!Number.isInteger(data.nextOffset) || data.nextOffset <= offset))) {
      throw new ApiError('The account response could not be read safely. Refresh before making changes.')
    }
    values.push(...data[field])
    if (!data.hasMore) return values
    offset = data.nextOffset
  } while (true)
}
