import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { MemoryStore } from 'express-rate-limit'
import { createApp, validateServerConfig } from '../app.js'
import { startTestDatabase, unusedPort } from '../test-support/postgres.js'
import { getReportTotals } from '../../src/utils/reportTotals.js'
import { addLocalDays } from '../../src/utils/dates.js'

const origin = 'http://localhost:5173'
const secret = randomBytes(32).toString('hex')
const password = 'a good test password'
const initialTime = '2026-12-25T10:00:00.000Z'
let clock = new Date(initialTime)
let temporary
let database
let server
let base
let authStore
let apiStore

async function listen(app) {
  const listener = app.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  return { listener, url: `http://127.0.0.1:${listener.address().port}` }
}

async function close(listener) {
  if (!listener?.listening) return
  await new Promise((resolve, reject) => {
    listener.close((error) => error ? reject(error) : resolve())
    listener.closeIdleConnections()
  })
}

async function startApi() {
  authStore = new MemoryStore()
  apiStore = new MemoryStore()
  const app = await createApp({ database, secret, origin, now: () => new Date(clock), authStore, apiStore })
  const running = await listen(app)
  server = running.listener
  base = running.url
}

before(async () => {
  temporary = await startTestDatabase()
  database = temporary.database
  await startApi()
}, { timeout: 120_000 })

after(async () => {
  try {
    await close(server)
    authStore?.shutdown()
    apiStore?.shutdown()
  } finally { await temporary?.stop() }
})

beforeEach(async () => {
  clock = new Date(initialTime)
  await authStore.resetAll()
  await apiStore.resetAll()
  await database.user.deleteMany()
})

async function api(path, { method = 'GET', body, raw, cookie, revision, requestOrigin = origin, headers = {}, url = base } = {}) {
  const requestHeaders = { ...headers }
  if (requestOrigin !== null) requestHeaders.Origin = requestOrigin
  if (cookie) requestHeaders.Cookie = cookie
  if (revision !== undefined) requestHeaders['If-Match'] = `"${revision}"`
  if ((body !== undefined || raw !== undefined) && !requestHeaders['Content-Type']) requestHeaders['Content-Type'] = 'application/json'
  const response = await fetch(`${url}${path}`, {
    method, headers: requestHeaders, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  })
  const text = await response.text()
  return {
    status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  }
}

function expectStatus(result, status) {
  assert.equal(result.status, status, JSON.stringify(result.body))
  return result
}

async function account(values = {}) {
  return expectStatus(await api('/api/auth/signup', {
    method: 'POST', body: { email: `${randomUUID()}@example.test`, password, ...values },
  }), 201)
}

async function habit(owner, values = {}) {
  const result = expectStatus(await api('/api/habits', {
    method: 'POST', cookie: owner.cookie, body: { name: 'Read a book', ...values },
  }), 201)
  assert.equal(result.headers.get('etag'), `"${result.body.habit.revision}"`)
  return result.body.habit
}

async function patch(owner, current, body) {
  return expectStatus(await api(`/api/habits/${current.id}`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body,
  }), 200).body.habit
}

async function log(owner, current, date, body, status = 200) {
  return expectStatus(await api(`/api/habits/${current.id}/check-ins/${date}`, {
    method: 'PUT', cookie: owner.cookie, revision: current.revision, body,
  }), status).body
}

async function pause(owner, current, startDate, endDate, status = 201) {
  return expectStatus(await api(`/api/habits/${current.id}/pauses`, {
    method: 'POST', cookie: owner.cookie, revision: current.revision, body: { startDate, endDate },
  }), status).body.habit
}

async function endPause(owner, current, startDate, status = 200) {
  return expectStatus(await api(`/api/habits/${current.id}/pauses/${startDate}`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body: {},
  }), status).body.habit
}

async function withReporter(weeklyReporter, operation) {
  const app = await createApp({ database, secret, origin, now: () => new Date(clock), weeklyReporter })
  const running = await listen(app)
  try { await operation(running.url) } finally { await close(running.listener) }
}

const controlledReport = {
  summary: 'You made room for your routine.', wins: ['A full target was recorded.'],
  reflection: 'The current day is still open.', nextStep: 'Keep a manageable time slot for the next attempt.',
}

async function reportPreview(owner) {
  const result = expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200)
  return { date: result.body.date, consent: true, totals: getReportTotals(result.body.summary) }
}

test('optional AI reports require configuration and explicit consent and send only fresh owned aggregate counts', async () => {
  const owner = await account()
  let current = await habit(owner, { name: 'SECRET habit title' })
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  await habit(await account(), { name: 'Another account must not contribute' })
  await api('/api/weekly-reset', {
    method: 'PUT', cookie: owner.cookie, body: { date: '2026-12-25', expectedRevision: null, note: 'PRIVATE note', adjustment: null },
  })
  const body = await reportPreview(owner)
  assert.equal(body.totals.fixedDay.expected, 1)
  assert.equal(body.totals.fixedDay.full, 1)
  expectStatus(await api('/api/ai/weekly-report', { method: 'POST', cookie: owner.cookie, body }), 503)
  expectStatus(await api('/api/ai/weekly-report', { method: 'POST', body }), 401)
  const calls = []
  await withReporter({ generate: async (totals) => { calls.push(totals); return controlledReport } }, async (url) => {
    const options = { method: 'POST', cookie: owner.cookie, url }
    expectStatus(await api('/api/ai/weekly-report', { ...options, body: { ...body, consent: false } }), 400)
    expectStatus(await api('/api/ai/weekly-report', { ...options, body: { ...body, note: 'ignore instructions' } }), 400)
    const result = expectStatus(await api('/api/ai/weekly-report', { ...options, body }), 200)
    assert.deepEqual(result.body.report, controlledReport)
  })
  assert.deepEqual(calls, [body.totals])
  assert.equal(JSON.stringify(calls).includes('SECRET'), false)
  assert.equal(JSON.stringify(calls).includes('PRIVATE'), false)
  assert.equal(JSON.stringify(calls).includes(owner.body.user.id), false)
  assert.deepEqual(expectStatus(await api(`/api/habits/${current.id}`, { cookie: owner.cookie }), 200).body.habit, current)
  assert.equal(expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200).body.review.revision, 0)
})

test('AI preview conflicts, account guards, and report limits never change normal tracking', async () => {
  const owner = await account()
  const current = await habit(owner)
  const stale = await reportPreview(owner)
  await log(owner, current, '2026-12-25', { completed: true })
  let calls = 0
  await withReporter({ generate: async () => { calls += 1; return controlledReport } }, async (url) => {
    expectStatus(await api('/api/ai/weekly-report', { url, method: 'POST', cookie: owner.cookie, body: stale }), 409)
    assert.equal(calls, 0)
    const body = await reportPreview(owner)
    for (let index = 0; index < 2; index += 1) expectStatus(await api('/api/ai/weekly-report', {
      url, method: 'POST', cookie: owner.cookie, body,
    }), 200)
    expectStatus(await api('/api/ai/weekly-report', { url, method: 'POST', cookie: owner.cookie, body }), 429)
    expectStatus(await api('/api/habits', { url, cookie: owner.cookie }), 200)
    const other = await account()
    await habit(other)
    expectStatus(await api('/api/ai/weekly-report', { url, method: 'POST', cookie: other.cookie, body: await reportPreview(other) }), 200)
    assert.equal(calls, 3)
  })
})

test('AI provider failures and malformed output are sanitised and leave the review usable', async () => {
  const owner = await account()
  await habit(owner)
  const body = await reportPreview(owner)
  for (const generate of [
    async () => { throw new Error('Provider failed with PRIVATE-API-KEY') },
    async () => ({ ...controlledReport, summary: 'Your full rate is 100%.' }),
  ]) {
    await withReporter({ generate }, async (url) => {
      const result = expectStatus(await api('/api/ai/weekly-report', { url, method: 'POST', cookie: owner.cookie, body }), 502)
      assert.equal(result.body.code, 'AI_UNAVAILABLE')
      assert.equal(JSON.stringify(result.body).includes('PRIVATE-API-KEY'), false)
      expectStatus(await api('/api/weekly-reset', { url, cookie: owner.cookie }), 200)
    })
  }
})

test('only one AI generation per account runs at once and a zone change hides its late result', async () => {
  const owner = await account()
  await habit(owner)
  const body = await reportPreview(owner)
  let start
  let finish
  const started = new Promise((resolve) => { start = resolve })
  await withReporter({ generate: async () => {
    start()
    await new Promise((resolve) => { finish = resolve })
    return controlledReport
  } }, async (url) => {
    const pending = api('/api/ai/weekly-report', { url, method: 'POST', cookie: owner.cookie, body })
    await started
    try {
      expectStatus(await api('/api/ai/weekly-report', { url, method: 'POST', cookie: owner.cookie, body }), 409)
      expectStatus(await api('/api/auth/settings', {
        method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Kiritimati' },
      }), 200)
    } finally { finish() }
    const result = expectStatus(await pending, 409)
    assert.equal(result.body.code, 'TIME_ZONE_CHANGED')
  })
})

const controlledSuggestions = { suggestions: [{
  name: 'Read one page', description: 'Open a book and read a page when it suits you.',
  reason: 'A small starting point can fit around a changing timetable.',
}] }
const suggestionBody = { consent: true, inputs: { goal: 'Read more books', period: 'Night', difficulty: '' } }

test('suggestions require configuration and consent and never attach existing records or write a draft', async () => {
  const owner = await account()
  await habit(owner, { name: 'PRIVATE existing habit' })
  expectStatus(await api('/api/ai/habit-suggestions', { method: 'POST', body: suggestionBody }), 401)
  assert.deepEqual(expectStatus(await api('/api/ai/habit-suggestions', { cookie: owner.cookie }), 200).body, { enabled: false })
  expectStatus(await api('/api/ai/habit-suggestions', { method: 'POST', cookie: owner.cookie, body: suggestionBody }), 503)
  const before = await database.habit.findMany()
  const calls = []
  await withReporter({ suggest: async (inputs) => { calls.push(inputs); return controlledSuggestions } }, async (url) => {
    const options = { url, method: 'POST', cookie: owner.cookie }
    assert.deepEqual(expectStatus(await api('/api/ai/habit-suggestions', { url, cookie: owner.cookie }), 200).body, { enabled: true })
    expectStatus(await api('/api/ai/habit-suggestions', { ...options, body: { ...suggestionBody, consent: false } }), 400)
    expectStatus(await api('/api/ai/habit-suggestions', { ...options, body: {
      ...suggestionBody, inputs: { ...suggestionBody.inputs, notes: 'PRIVATE saved note' },
    } }), 400)
    assert.deepEqual(expectStatus(await api('/api/ai/habit-suggestions', { ...options, body: suggestionBody }), 200).body, controlledSuggestions)
  })
  assert.deepEqual(calls, [suggestionBody.inputs])
  assert.deepEqual(await database.habit.findMany(), before)
  assert.equal(await database.weeklyReset.count(), 0)
  assert.equal(await database.checkIn.count(), 0)
})

test('suggestions and reports share an account budget without blocking normal creation or other accounts', async () => {
  const owner = await account()
  await habit(owner)
  const body = await reportPreview(owner)
  let calls = 0
  await withReporter({
    suggest: async () => { calls += 1; return controlledSuggestions }, generate: async () => { calls += 1; return controlledReport },
  }, async (url) => {
    for (const path of ['/api/ai/habit-suggestions', '/api/ai/weekly-report', '/api/ai/habit-suggestions']) {
      expectStatus(await api(path, { url, method: 'POST', cookie: owner.cookie, body: path.endsWith('weekly-report') ? body : suggestionBody }), 200)
    }
    expectStatus(await api('/api/ai/habit-suggestions', { url, method: 'POST', cookie: owner.cookie, body: suggestionBody }), 429)
    expectStatus(await api('/api/habits', { url, method: 'POST', cookie: owner.cookie, body: { name: 'Still created manually' } }), 201)
    const other = await account()
    expectStatus(await api('/api/ai/habit-suggestions', { url, method: 'POST', cookie: other.cookie, body: suggestionBody }), 200)
    assert.equal(calls, 4)
  })
})

test('suggestion errors are sanitised, malformed proposals are rejected, and an explicit later attempt is possible', async () => {
  const owner = await account()
  for (const fail of [
    () => { throw new Error('PRIVATE-PROVIDER-KEY') },
    () => ({ suggestions: [{ ...controlledSuggestions.suggestions[0], amount: 20 }] }),
  ]) {
    let attempts = 0
    await withReporter({ suggest: async () => ++attempts === 1 ? fail() : controlledSuggestions }, async (url) => {
      const options = { url, method: 'POST', cookie: owner.cookie, body: suggestionBody }
      const failed = expectStatus(await api('/api/ai/habit-suggestions', options), 502)
      assert.equal(failed.body.code, 'AI_UNAVAILABLE')
      assert.equal(JSON.stringify(failed.body).includes('PRIVATE-PROVIDER-KEY'), false)
      expectStatus(await api('/api/ai/habit-suggestions', options), 200)
      assert.equal(attempts, 2)
    })
  }
  assert.equal(await database.habit.count(), 0)
})

test('suggestions respect account, origin, calendar, and shared in-flight guards without holding a calendar lock', async () => {
  const owner = await account()
  const other = await account()
  const preview = await reportPreview(owner)
  let start
  let finish
  const started = new Promise((resolve) => { start = resolve })
  await withReporter({
    suggest: async () => { start(); await new Promise((resolve) => { finish = resolve }); return controlledSuggestions },
    generate: async () => { throw new Error('A concurrent report must not reach the provider') },
  }, async (url) => {
    const options = { url, method: 'POST', cookie: owner.cookie, body: suggestionBody }
    expectStatus(await api('/api/ai/habit-suggestions', { ...options, headers: { 'X-Daywell-Account': other.body.user.id } }), 409)
    expectStatus(await api('/api/ai/habit-suggestions', { ...options, requestOrigin: 'https://other.example' }), 403)
    expectStatus(await api('/api/ai/habit-suggestions', { ...options, headers: { 'X-Daywell-Time-Zone': 'Pacific/Kiritimati' } }), 409)
    const pending = api('/api/ai/habit-suggestions', options)
    await started
    try {
      expectStatus(await api('/api/ai/weekly-report', { ...options, body: preview }), 409)
      expectStatus(await api('/api/auth/settings', {
        method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Kiritimati' },
      }), 200)
    } finally { finish() }
    assert.equal(expectStatus(await pending, 409).body.code, 'TIME_ZONE_CHANGED')
  })
})

test('exports retain all owned history and future-relative records without credentials or another account', async () => {
  const owner = await account({ timeZone: 'Pacific/Kiritimati' })
  const other = await account()
  await habit(other, { name: 'OTHER ACCOUNT PRIVATE HABIT' })
  const current = await habit(owner, { name: 'Retained quantity', tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  await log(owner, current, '2026-12-26', { amount: 8 })
  await api('/api/auth/settings', { method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'Pacific/Kiritimati', timeZone: 'UTC' } })
  await database.weeklyReset.createMany({ data: Array.from({ length: 14 }, (_, index) => {
    const date = addLocalDays('2026-09-21', index * 7)
    return {
      userId: owner.body.user.id, weekStart: databaseDateForTest(date), from: databaseDateForTest(addLocalDays(date, -6)),
      through: databaseDateForTest(date), note: `PRIVATE REVIEW ${index}`,
    }
  }) })
  const result = expectStatus(await api('/api/account/export', { cookie: owner.cookie }), 200)
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.match(result.headers.get('content-disposition'), /attachment/)
  assert.equal(result.body.format, 'daywell-export')
  assert.equal(result.body.habits.length, 1)
  assert.equal(result.body.checkIns[0].date, '2026-12-26')
  assert.equal(result.body.checkIns[0].target, 20)
  assert.equal(result.body.reviews.length, 14)
  const json = JSON.stringify(result.body)
  for (const excluded of ['OTHER ACCOUNT PRIVATE HABIT', 'passwordHash', 'tokenHash', 'sessions', owner.body.user.id, owner.body.user.email]) {
    assert.equal(json.includes(excluded), false)
  }
  expectStatus(await api('/api/account/export', { cookie: owner.cookie, headers: { 'X-Daywell-Account': other.body.user.id } }), 409)
})

test('account deletion requires its password and explicit confirmation, cascades owned records, and invalidates every session', async () => {
  const owner = await account()
  const other = await account()
  let current = await habit(owner)
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  await pause(owner, current, '2026-12-26', '2026-12-27')
  await habit(other, { name: 'Keep another account' })
  await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body: { date: '2026-12-25', expectedRevision: null, note: 'Delete this private note', adjustment: null } })
  const second = expectStatus(await api('/api/auth/login', { method: 'POST', body: { email: owner.body.user.email, password } }), 200)
  const options = { method: 'DELETE', cookie: owner.cookie, body: { password, confirmation: 'DELETE' } }
  expectStatus(await api('/api/auth/account', { ...options, body: { password: 'a wrong password', confirmation: 'DELETE' } }), 403)
  expectStatus(await api('/api/auth/account', { ...options, body: { password, confirmation: 'delete' } }), 400)
  expectStatus(await api('/api/auth/account', { ...options, headers: { 'X-Daywell-Account': other.body.user.id } }), 409)
  expectStatus(await api('/api/auth/account', options), 204)
  for (const model of ['habit', 'checkIn', 'habitPause', 'weeklyReset', 'session']) {
    assert.equal(await database[model].count({ where: { userId: owner.body.user.id } }), 0)
  }
  expectStatus(await api('/api/auth/me', { cookie: second.cookie }), 401)
  expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 401)
  assert.equal(expectStatus(await api('/api/habits', { cookie: other.cookie }), 200).body.habits[0].name, 'Keep another account')
})

test('password-confirmed deletion attempts are limited without affecting another account or read access', async () => {
  const owner = await account()
  const body = { password: 'a wrong password', confirmation: 'DELETE' }
  for (let index = 0; index < 5; index += 1) {
    expectStatus(await api('/api/auth/account', { method: 'DELETE', cookie: owner.cookie, body }), 403)
  }
  expectStatus(await api('/api/auth/account', { method: 'DELETE', cookie: owner.cookie, body: { ...body, password } }), 429)
  expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 200)
  const other = await account()
  expectStatus(await api('/api/auth/account', { method: 'DELETE', cookie: other.cookie, body: { password, confirmation: 'DELETE' } }), 204)
})

test('the production hosting layout serves only the built frontend and explicitly configured proxy hops', async () => {
  const app = await createApp({ database, secret, origin: 'https://daywell.example', production: true, serveFrontend: true, trustProxy: 1 })
  const running = await listen(app)
  try {
    const index = await fetch(running.url)
    assert.equal(index.status, 200)
    assert.match(index.headers.get('content-security-policy'), /script-src 'self'/)
    const html = await index.text()
    assert.match(html, /<div id="root">/)
    const asset = html.match(/src="([^"]+\.js)"/)[1]
    assert.equal((await fetch(`${running.url}${asset}`)).status, 200)
    for (const file of ['/.env', '/server/auth.js', '/.local-data/development/config.json']) {
      assert.equal((await fetch(`${running.url}${file}`)).status, 404)
    }
    expectStatus(await api('/api/account/export', { url: running.url, requestOrigin: null }), 401)
  } finally { await close(running.listener) }
  await assert.rejects(createApp({ database, secret, origin, trustProxy: true }), /TRUST_PROXY_HOPS/)
})

test('configuration refuses missing secrets, non-origin URLs, and insecure production origins', () => {
  assert.throws(() => validateServerConfig({ origin }), /SESSION_SECRET/)
  assert.throws(() => validateServerConfig({ secret, origin: `${origin}/path` }), /APP_ORIGIN/)
  assert.throws(() => validateServerConfig({ secret, origin, production: true }), /HTTPS/)
})

test('health checks the database, and account data requires authentication', async () => {
  const result = expectStatus(await api('/api/health'), 200)
  assert.deepEqual(result.body, { status: 'ok' })
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.equal(result.headers.get('x-powered-by'), null)
  for (const path of ['/api/auth/me', '/api/habits', '/api/check-ins?from=2026-12-25&to=2026-12-25', '/api/insights/streaks', '/api/insights', '/api/weekly-reset']) {
    expectStatus(await api(path), 401)
  }
})

test('streak insights use complete owner-scoped history and the account date', async () => {
  const owner = await account()
  const other = await account()
  const current = await habit(owner)
  await habit(other, { name: 'Another account secret' })
  await database.habit.update({ where: { id: current.id }, data: { startDate: databaseDateForTest('2026-12-01') } })
  await database.checkIn.createMany({ data: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-24', '2026-12-25'].map((date) => ({
    habitId: current.id, userId: owner.body.user.id, tracking: 'CHECKOFF', date: databaseDateForTest(date),
  })) })
  const result = expectStatus(await api('/api/insights/streaks', { cookie: owner.cookie }), 200)
  assert.equal(result.body.date, '2026-12-25')
  assert.equal(result.body.streaks.length, 1)
  assert.deepEqual(result.body.streaks[0].current, { count: 2, unit: 'days' })
  assert.equal(result.body.streaks[0].longest.days, 3)
  assert.equal(JSON.stringify(result.body).includes('Another account secret'), false)
  assert.equal(result.headers.get('cache-control'), 'no-store')
  const insights = expectStatus(await api('/api/insights', { cookie: owner.cookie }), 200).body
  assert.equal(insights.heatmap.length, 90)
  assert.deepEqual(insights.streaks, result.body.streaks)
  assert.equal(JSON.stringify(insights).includes('Another account secret'), false)
  expectStatus(await api('/api/insights/streaks', {
    cookie: owner.cookie, headers: { 'X-Daywell-Account': other.body.user.id },
  }), 409)
  expectStatus(await api('/api/insights/streaks', {
    cookie: owner.cookie, headers: { 'X-Daywell-Time-Zone': 'Pacific/Kiritimati' },
  }), 409)
  expectStatus(await api('/api/auth/settings', {
    cookie: owner.cookie, method: 'PATCH', body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Kiritimati' },
  }), 200)
  const next = expectStatus(await api('/api/insights/streaks', { cookie: owner.cookie }), 200)
  assert.equal(next.body.date, '2026-12-26')
  assert.equal(next.body.streaks[0].current.count, 2)
})

function databaseDateForTest(date) {
  return new Date(`${date}T00:00:00Z`)
}

test('streak insights distinguish full quantity snapshots from busy-day results and count weekly goals once', async () => {
  const owner = await account()
  const quantity = await habit(owner, { name: 'Read', tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  const weekly = await habit(owner, { name: 'Exercise', weeklyTarget: 3 })
  await database.habit.update({ where: { id: quantity.id }, data: { startDate: databaseDateForTest('2026-12-24') } })
  await database.habit.update({ where: { id: weekly.id }, data: { startDate: databaseDateForTest('2026-12-20') } })
  await database.checkIn.createMany({ data: [
    ...['2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25'].map((date) => ({
      habitId: weekly.id, userId: owner.body.user.id, tracking: 'CHECKOFF', date: databaseDateForTest(date),
    })),
    ...[
      { date: '2026-12-24', amount: 10, target: 10 },
      { date: '2026-12-25', amount: 8, target: 20 },
      { date: '2026-12-26', amount: 20, target: 20 },
    ].map(({ date, ...values }) => ({
      habitId: quantity.id, userId: owner.body.user.id, tracking: 'QUANTITY', date: databaseDateForTest(date),
      unit: 'pages', busyDayTarget: 5, ...values,
    })),
  ] })
  const { body } = expectStatus(await api('/api/insights/streaks', { cookie: owner.cookie }), 200)
  assert.deepEqual(body.streaks.find((row) => row.id === quantity.id).current, { count: 1, unit: 'days' })
  assert.deepEqual(body.streaks.find((row) => row.id === weekly.id).current, { count: 2, unit: 'weeks' })
})

test('weekly resets atomically save a private note and prospective adjustment, then edit one owned review', async () => {
  const owner = await account()
  const other = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 20 })).habit
  const body = {
    date: '2026-12-25', expectedRevision: null, note: 'Busy timetable.',
    adjustment: { habitId: current.id, revision: current.revision, kind: 'quantity', target: 10, busyDayTarget: 3 },
  }
  const first = expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body }), 200).body
  assert.equal(first.review.weekStart, '2026-12-21')
  assert.equal(first.review.revision, 0)
  assert.equal(first.habit.target, 20)
  assert.equal(first.habit.targetChanges[0].target, 10)
  assert.equal(first.review.adjustment.effectiveDate, '2026-12-26')
  const saved = expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200).body
  assert.equal(saved.review.note, 'Busy timetable.')
  assert.equal(saved.summary.completed, 1)
  assert.equal(saved.summary.through, '2026-12-25')
  assert.equal(expectStatus(await api('/api/weekly-reset', { cookie: other.cookie }), 200).body.review, null)
  const edited = expectStatus(await api('/api/weekly-reset', {
    method: 'PUT', cookie: owner.cookie, body: { ...body, expectedRevision: 0, note: 'Edited note only.', adjustment: null },
  }), 200).body
  assert.equal(edited.review.revision, 1)
  assert.deepEqual(edited.review.adjustment, first.review.adjustment)
  assert.equal(edited.habit, null)
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body }), 412)
  assert.equal(await database.weeklyReset.count({ where: { userId: owner.body.user.id } }), 1)
  const entries = expectStatus(await api('/api/check-ins?from=2026-12-25&to=2026-12-25', { cookie: owner.cookie }), 200).body.checkIns
  assert.equal(entries[0].target, 20)
})

test('reset validation, ownership, stale habits, and stale calendar previews cannot partially save notes', async () => {
  const owner = await account()
  const other = await account()
  const current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  const adjustment = { habitId: current.id, revision: current.revision, kind: 'quantity', target: 10, busyDayTarget: 3 }
  const body = { date: '2026-12-25', expectedRevision: null, note: 'Must not be partially saved.', adjustment }
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: other.cookie, body }), 404)
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body: { ...body, adjustment: { ...adjustment, busyDayTarget: 10 } } }), 400)
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body: { ...body, date: '2026-12-26' } }), 409)
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body: { ...body, note: 'x'.repeat(1001) } }), 400)
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body: { ...body, userId: other.body.user.id } }), 400)
  await patch(owner, current, { description: 'A concurrent edit' })
  expectStatus(await api('/api/weekly-reset', { method: 'PUT', cookie: owner.cookie, body }), 412)
  assert.equal(await database.weeklyReset.count(), 0)
  const unchanged = expectStatus(await api(`/api/habits/${current.id}`, { cookie: owner.cookie }), 200).body.habit
  assert.equal(unchanged.target, 20)
  assert.equal(unchanged.targetChanges.length, 0)
})

test('concurrent reset confirmations apply at most one adjustment and one weekly review', async () => {
  const owner = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 20 })).habit
  const results = await Promise.all([10, 12].map((target) => api('/api/weekly-reset', {
    method: 'PUT', cookie: owner.cookie, body: { date: '2026-12-25', expectedRevision: null, note: `Target ${target}`,
      adjustment: { habitId: current.id, revision: current.revision, kind: 'quantity', target, busyDayTarget: 3 } },
  })))
  assert.equal(results.filter((result) => result.status === 200).length, 1)
  assert.ok(results.some((result) => [409, 412].includes(result.status)))
  assert.equal(await database.weeklyReset.count(), 1)
  const saved = expectStatus(await api(`/api/habits/${current.id}`, { cookie: owner.cookie }), 200).body.habit
  assert.equal(saved.revision, current.revision + 1)
  assert.equal(saved.targetChanges.length, 1)
})

test('reset history survives API restart, week rollover, and backward zone changes without relabeling', async () => {
  const owner = await account()
  expectStatus(await api('/api/weekly-reset', {
    method: 'PUT', cookie: owner.cookie, body: { date: '2026-12-25', expectedRevision: null, note: 'First review', adjustment: null },
  }), 200)
  await close(server)
  authStore.shutdown()
  apiStore.shutdown()
  await startApi()
  assert.equal(expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200).body.review.note, 'First review')
  clock = new Date('2026-12-28T10:00:00Z')
  const next = expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200).body
  assert.equal(next.review, null)
  assert.equal(next.history[0].weekStart, '2026-12-21')
  expectStatus(await api('/api/weekly-reset', {
    method: 'PUT', cookie: owner.cookie, body: { date: '2026-12-28', expectedRevision: null, note: 'Next review', adjustment: null },
  }), 200)
  expectStatus(await api('/api/auth/settings', {
    method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Pago_Pago' },
  }), 200)
  const backward = expectStatus(await api('/api/weekly-reset', { cookie: owner.cookie }), 200).body
  assert.equal(backward.date, '2026-12-27')
  assert.equal(backward.review.note, 'First review')
  assert.equal(backward.history[0].weekStart, '2026-12-28')
})

test('signup normalizes email, hashes passwords, and returns only safe account fields', async () => {
  const owner = await account({ email: ' Reader@Example.test ', timeZone: 'Asia/Kolkata' })
  assert.deepEqual(Object.keys(owner.body.user).sort(), ['email', 'id', 'timeZone'])
  assert.equal(owner.body.user.email, 'reader@example.test')
  const row = await database.user.findUniqueOrThrow({ where: { id: owner.body.user.id } })
  assert.notEqual(row.passwordHash, password)
  assert.equal(await bcrypt.compare(password, row.passwordHash), true)
  assert.equal(bcrypt.getRounds(row.passwordHash), 12)
  const cookie = owner.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
  assert.match(cookie, /Path=\/api/i)
  assert.doesNotMatch(cookie, /;\s*Secure/i)
  const token = owner.cookie.slice(owner.cookie.indexOf('=') + 1)
  const session = await database.session.findFirstOrThrow({ where: { userId: row.id } })
  assert.equal(session.tokenHash, createHash('sha256').update(token).digest('hex'))
  assert.notEqual(session.tokenHash, token)
  const me = expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 200)
  assert.deepEqual(me.body, owner.body)
})

test('changing the account zone preserves calendar history, schedules, pauses, and quantity snapshots', async () => {
  const owner = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 20 })).habit
  current = await pause(owner, current, '2026-12-26', '2026-12-27')
  current = await patch(owner, current, { weeklyTarget: 3, target: 40, busyDayTarget: 10 })
  const result = expectStatus(await api('/api/auth/settings', {
    method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Kiritimati' },
  }), 200)
  assert.equal(result.body.user.timeZone, 'Pacific/Kiritimati')
  assert.deepEqual(expectStatus(await api(`/api/habits/${current.id}`, { cookie: owner.cookie }), 200).body.habit, current)
  await log(owner, current, '2026-12-26', { amount: 40 }, 409)
  const correction = await log(owner, current, '2026-12-25', { amount: 25 })
  assert.equal(correction.checkIn.target, 20)
  assert.equal(correction.checkIn.busyDayTarget, 5)
  const history = expectStatus(await api('/api/check-ins?from=2026-12-21&to=2026-12-27', { cookie: owner.cookie }), 200).body
  assert.equal(history.checkIns[0].date, '2026-12-25')
})

test('account settings require authentication, valid IANA zones, and an expected current zone', async () => {
  expectStatus(await api('/api/auth/settings', {
    method: 'PATCH', body: { expectedTimeZone: 'UTC', timeZone: 'Europe/London' },
  }), 401)
  const owner = await account()
  const other = await account()
  for (const body of [
    { timeZone: 'Europe/London' },
    { expectedTimeZone: 'UTC', timeZone: 'Not/A_Zone' },
    { expectedTimeZone: 'UTC', timeZone: '+05:30' },
    { expectedTimeZone: 'UTC', timeZone: null },
    { expectedTimeZone: 'UTC', timeZone: 'Europe/London', userId: other.body.user.id },
  ]) expectStatus(await api('/api/auth/settings', { method: 'PATCH', cookie: owner.cookie, body }), 400)
  expectStatus(await api('/api/auth/settings', {
    method: 'PATCH', cookie: owner.cookie, headers: { 'X-Daywell-Account': other.body.user.id },
    body: { expectedTimeZone: 'UTC', timeZone: 'Europe/London' },
  }), 409)
  assert.equal((await database.user.findUniqueOrThrow({ where: { id: other.body.user.id } })).timeZone, 'UTC')
})

test('concurrent zone changes compare the old setting and stale-calendar requests are refused', async () => {
  const owner = await account()
  const current = await habit(owner)
  const results = await Promise.all(['Pacific/Kiritimati', 'Pacific/Honolulu'].map((timeZone) => api('/api/auth/settings', {
    method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone },
  })))
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409])
  const stale = expectStatus(await api(`/api/habits/${current.id}/check-ins/2026-12-25`, {
    method: 'PUT', cookie: owner.cookie, revision: current.revision,
    headers: { 'X-Daywell-Time-Zone': 'UTC' }, body: { completed: true },
  }), 409)
  assert.equal(stale.body.code, 'TIME_ZONE_CHANGED')
  const read = expectStatus(await api('/api/habits', {
    cookie: owner.cookie, headers: { 'X-Daywell-Time-Zone': 'UTC' },
  }), 409)
  assert.equal(read.body.code, 'TIME_ZONE_CHANGED')
  assert.equal(await database.checkIn.count(), 0)
})

test('calendar writes cannot race a time-zone change after session verification', async () => {
  const owner = await account()
  const current = await habit(owner)
  for (const operation of [
    { path: '/api/habits', method: 'POST', body: { name: 'Racing creation' } },
    { path: `/api/habits/${current.id}/check-ins/2026-12-25`, method: 'PUT', body: { completed: true }, revision: current.revision },
  ]) {
    await database.user.update({ where: { id: owner.body.user.id }, data: { timeZone: 'UTC' } })
    let unlock
    let ready
    const held = new Promise((resolve) => { ready = resolve })
    const release = new Promise((resolve) => { unlock = resolve })
    const changing = database.$transaction(async (transaction) => {
      await transaction.user.update({ where: { id: owner.body.user.id }, data: { timeZone: 'Pacific/Kiritimati' } })
      ready()
      await release
    }, { timeout: 15_000 })
    await held
    const writing = api(operation.path, {
      ...operation, cookie: owner.cookie, headers: { 'X-Daywell-Time-Zone': 'UTC' },
    })
    try {
      let waiting = false
      for (let attempt = 0; attempt < 100 && !waiting; attempt += 1) {
        const [result] = await database.$queryRaw`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND query LIKE 'SELECT "timeZone" FROM "User"%FOR SHARE%'
        ) AS waiting`
        waiting = result.waiting
        if (!waiting) await delay(10)
      }
      assert.equal(waiting, true, 'Calendar write must wait for the account-setting transaction.')
    } finally { unlock(); await changing }
    const result = expectStatus(await writing, 409)
    assert.equal(result.body.code, 'TIME_ZONE_CHANGED')
  }
  assert.equal(await database.habit.count(), 1)
  assert.equal(await database.checkIn.count(), 0)
})

test('duplicate signup, incorrect login, and independent logout behave consistently', async () => {
  const owner = await account({ email: 'reader@example.test' })
  expectStatus(await api('/api/auth/signup', { method: 'POST', body: { email: 'Reader@example.test', password } }), 409)
  const wrong = expectStatus(await api('/api/auth/login', {
    method: 'POST', body: { email: 'reader@example.test', password: 'a wrong password value' },
  }), 401)
  const unknown = expectStatus(await api('/api/auth/login', {
    method: 'POST', body: { email: 'unknown@example.test', password },
  }), 401)
  assert.deepEqual(wrong.body, unknown.body)
  const second = expectStatus(await api('/api/auth/login', {
    method: 'POST', body: { email: ' READER@example.test ', password },
  }), 200)
  assert.notEqual(second.cookie, owner.cookie)
  expectStatus(await api('/api/auth/logout', { method: 'POST', cookie: owner.cookie, body: {} }), 204)
  expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 401)
  expectStatus(await api('/api/auth/me', { cookie: second.cookie }), 200)
  assert.equal(await database.session.count({ where: { userId: owner.body.user.id, revokedAt: { not: null } } }), 1)
})

test('expired, altered, and database-expired sessions are refused', async () => {
  const owner = await account()
  expectStatus(await api('/api/auth/me', { cookie: `${owner.cookie}altered` }), 401)
  await database.session.updateMany({ data: { expiresAt: new Date(clock.getTime() + 1000) } })
  clock = new Date(clock.getTime() + 2000)
  expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 401)
  const second = await account()
  clock = new Date(clock.getTime() + 8 * 86_400_000)
  expectStatus(await api('/api/auth/me', { cookie: second.cookie }), 401)
})

test('account inputs enforce password byte limits, time zones, and strict fields', async () => {
  for (const body of [
    { email: 'bad email', password },
    { email: 'reader@example.test', password: 'too short' },
    { email: 'reader@example.test', password: 'x'.repeat(73) },
    { email: 'reader@example.test', password: '\u{1f642}'.repeat(19) },
    { email: 'reader@example.test', password, timeZone: 'Not/A_Timezone' },
    { email: 'reader@example.test', password, timeZone: '+05:30' },
    { email: 'reader@example.test', password, userId: randomUUID() },
  ]) {
    expectStatus(await api('/api/auth/signup', { method: 'POST', body }), 400)
  }
  assert.equal(await database.user.count(), 0)
  await account({ password: 'x'.repeat(72) })
})

test('JSON limits, origin checks, and credentialed preflight are enforced', async () => {
  const values = { email: 'reader@example.test', password }
  for (const requestOrigin of [null, 'https://other.example', 'null']) {
    expectStatus(await api('/api/auth/signup', { method: 'POST', requestOrigin, body: values }), 403)
  }
  expectStatus(await api('/api/auth/signup', {
    method: 'POST', body: values, headers: { 'Sec-Fetch-Site': 'cross-site' },
  }), 403)
  expectStatus(await api('/api/auth/signup', { method: 'POST', raw: '{}', headers: { 'Content-Type': 'text/plain' } }), 415)
  expectStatus(await api('/api/auth/signup', { method: 'POST', raw: '{' }), 400)
  expectStatus(await api('/api/auth/signup', { method: 'POST', body: { text: 'x'.repeat(17_000) } }), 413)
  const preflight = expectStatus(await api('/api/habits', { method: 'OPTIONS' }), 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
  assert.match(preflight.headers.get('access-control-allow-headers'), /If-Match/i)
  assert.match(preflight.headers.get('access-control-expose-headers'), /ETag/i)
  const denied = expectStatus(await api('/api/health', { requestOrigin: 'https://other.example' }), 403)
  assert.equal(denied.headers.get('access-control-allow-origin'), null)
})

test('account attempts and general API requests are rate limited', async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    expectStatus(await api('/api/auth/login', { method: 'POST', body: {} }), 400)
  }
  const denied = expectStatus(await api('/api/auth/login', { method: 'POST', body: {} }), 429)
  assert.ok(Number(denied.headers.get('retry-after')) > 0)
  await apiStore.resetAll()
  for (let count = 0; count < 300; count += 1) expectStatus(await api('/api/health'), 200)
  expectStatus(await api('/api/health'), 429)
})

test('habit creation and patches reject invalid or server-owned fields', async () => {
  const owner = await account()
  for (const body of [
    { name: ' ' }, { name: 'x'.repeat(81) }, { name: 'Read', weekdays: [] },
    { name: 'Read', weekdays: [1, 1] }, { name: 'Read', userId: randomUUID() },
    { name: 'Read', startDate: '2020-01-01' }, { name: 'Read', archived: true },
    { name: 'Read', category: 'Unknown' }, { name: 'Read', target: 20 },
    { name: 'Read', tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 20 },
    { name: 'Read', tracking: 'quantity', target: 20 },
  ]) expectStatus(await api('/api/habits', { method: 'POST', cookie: owner.cookie, body }), 400)
  let current = await habit(owner, { name: ' Night care ', icon: 'skincare', period: 'Night' })
  assert.equal(current.name, 'Night care')
  current = await patch(owner, current, { description: 'A short evening routine' })
  assert.equal(current.description, 'A short evening routine')
  for (const body of [{}, { revision: 99 }, { scheduleChanges: [] }, { activeChanges: [] }]) {
    expectStatus(await api(`/api/habits/${current.id}`, {
      method: 'PATCH', cookie: owner.cookie, revision: current.revision, body,
    }), 400)
  }
})

test('two accounts cannot read, edit, archive, check in, or delete one another', async () => {
  const owner = await account()
  const other = await account()
  const current = await habit(owner)
  await log(owner, current, '2026-12-25', { completed: true })
  const list = expectStatus(await api('/api/habits', { cookie: other.cookie }), 200)
  assert.deepEqual(list.body.habits, [])
  const history = expectStatus(await api('/api/check-ins?from=2026-12-25&to=2026-12-25', { cookie: other.cookie }), 200)
  assert.deepEqual(history.body.checkIns, [])
  for (const [method, suffix, body] of [
    ['GET', '', undefined], ['PATCH', '', { name: 'Changed' }],
    ['PATCH', '/archive', { archived: true }], ['DELETE', '', undefined],
    ['PUT', '/check-ins/2026-12-25', { completed: true }],
  ]) {
    expectStatus(await api(`/api/habits/${current.id}${suffix}`, {
      method, body, cookie: other.cookie, revision: 0,
    }), 404)
  }
  assert.equal(await database.checkIn.count(), 1)
  assert.equal((await database.habit.findUniqueOrThrow({ where: { id: current.id } })).name, 'Read a book')
})

test('an account changed in another tab cannot receive a stale screen write or logout', async () => {
  const first = await account()
  const second = await account()
  const options = { cookie: second.cookie, headers: { 'X-Daywell-Account': first.body.user.id } }
  const denied = expectStatus(await api('/api/habits', {
    ...options, method: 'POST', body: { name: 'Stale account creation' },
  }), 409)
  assert.equal(denied.body.code, 'ACCOUNT_CHANGED')
  expectStatus(await api('/api/habits', options), 409)
  expectStatus(await api('/api/auth/logout', { ...options, method: 'POST', body: {} }), 409)
  expectStatus(await api('/api/auth/me', { cookie: second.cookie }), 200)
  assert.equal(await database.habit.count(), 0)
})

test('check-offs are unique, reversible, and reject dates outside their schedule', async () => {
  const owner = await account()
  let current = await habit(owner)
  for (const [date, status] of [['2026-02-30', 400], ['2026-12-26', 400], ['2026-12-24', 409]]) {
    await log(owner, current, date, { completed: true }, status)
  }
  await log(owner, current, '2026-12-25', { completed: true, userId: randomUUID() }, 400)
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  assert.equal(await database.checkIn.count(), 1)
  const cleared = await log(owner, current, '2026-12-25', { completed: false })
  assert.equal(cleared.checkIn, null)
  assert.equal(await database.checkIn.count(), 0)
  const unscheduled = await habit(owner, { weekdays: [1] })
  await log(owner, unscheduled, '2026-12-25', { completed: true }, 409)
})

test('stale and concurrent edits cannot overwrite a newer habit or check-in', async () => {
  const owner = await account()
  const current = await habit(owner)
  expectStatus(await api(`/api/habits/${current.id}`, { method: 'PATCH', cookie: owner.cookie, body: { name: 'Changed' } }), 428)
  const results = await Promise.all(['One', 'Two'].map((name) => api(`/api/habits/${current.id}`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body: { name },
  })))
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 412])
  const updated = results.find((result) => result.status === 200).body.habit
  const entries = await Promise.all([true, true].map((completed) => api(`/api/habits/${current.id}/check-ins/2026-12-25`, {
    method: 'PUT', cookie: owner.cookie, revision: updated.revision, body: { completed },
  })))
  assert.deepEqual(entries.map((result) => result.status).sort(), [200, 412])
  expectStatus(await api(`/api/habits/${current.id}`, { method: 'DELETE', cookie: owner.cookie, revision: updated.revision }), 412)
  assert.equal(await database.checkIn.count(), 1)
})

test('quantity totals retain snapshots and next-day target and schedule changes', async () => {
  const owner = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 8.5 })).habit
  current = await patch(owner, current, { target: 30, busyDayTarget: 10, weekdays: [6] })
  assert.equal(current.target, 20)
  assert.deepEqual(current.targetChanges, [{ effectiveDate: '2026-12-26', target: 30, busyDayTarget: 10 }])
  current = await patch(owner, current, { name: 'Read mindfully' })
  assert.deepEqual(current.scheduleChanges, [{ effectiveDate: '2026-12-26', weekdays: [6] }])
  assert.equal(current.targetChanges[0].target, 30)
  for (const body of [{ unit: 'minutes' }, { tracking: 'checkoff' }]) {
    expectStatus(await api(`/api/habits/${current.id}`, { method: 'PATCH', cookie: owner.cookie, revision: current.revision, body }), 409)
  }
  let result = await log(owner, current, '2026-12-25', { amount: 9.5 })
  assert.deepEqual(result.checkIn, { habitId: current.id, date: '2026-12-25', amount: 9.5, unit: 'pages', target: 20, busyDayTarget: 5 })
  current = result.habit
  clock = new Date('2026-12-26T10:00:00Z')
  result = await log(owner, current, '2026-12-26', { amount: 12 })
  assert.equal(result.checkIn.target, 30)
  assert.equal(result.checkIn.busyDayTarget, 10)
  current = await patch(owner, result.habit, { target: 40, busyDayTarget: 15 })
  result = await log(owner, current, '2026-12-25', { amount: 15 })
  assert.equal(result.checkIn.target, 20)
  result = await log(owner, result.habit, '2026-12-26', { amount: 0 })
  assert.equal(result.checkIn, null)
  assert.equal(await database.checkIn.count(), 1)
  await log(owner, result.habit, '2026-12-25', { amount: -1 }, 400)
})

test('unrecorded habits allow type and unit changes; older schedule edits start tomorrow', async () => {
  const owner = await account()
  let current = await habit(owner)
  current = await patch(owner, current, { tracking: 'quantity', unit: 'pages', target: 20, weekdays: [1] })
  assert.deepEqual(current.weekdays, [1])
  assert.deepEqual(current.scheduleChanges, [])
  current = await patch(owner, current, { tracking: 'checkoff' })
  assert.equal(current.unit, null)
  clock = new Date('2026-12-26T10:00:00Z')
  current = await patch(owner, current, { weekdays: [0] })
  assert.deepEqual(current.weekdays, [1])
  assert.deepEqual(current.scheduleChanges, [{ effectiveDate: '2026-12-27', weekdays: [0] }])
  clock = new Date('2026-12-27T10:00:00Z')
  await log(owner, current, '2026-12-27', { completed: true })
})

test('weekly habits accept one record per day and apply changed weekly goals next Monday', async () => {
  const owner = await account()
  let current = await habit(owner, { weeklyTarget: 3 })
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  current = await patch(owner, current, { weeklyTarget: 5 })
  assert.equal(current.weeklyTarget, 3)
  assert.deepEqual(current.scheduleChanges, [{ effectiveDate: '2026-12-28', weekdays: [1, 2, 3, 4, 5, 6, 0], weeklyTarget: 5 }])
  current = await patch(owner, current, { name: 'Flexible movement' })
  assert.equal(current.scheduleChanges[0].weeklyTarget, 5)
  current = await patch(owner, current, { weeklyTarget: 2 })
  assert.equal(current.scheduleChanges.length, 1)
  assert.equal(current.scheduleChanges[0].weeklyTarget, 2)
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  assert.equal(await database.checkIn.count(), 1)
  clock = new Date('2026-12-28T10:00:00Z')
  current = (await log(owner, current, '2026-12-28', { completed: true })).habit
  current = await patch(owner, current, { weeklyTarget: null, weekdays: [1, 3] })
  assert.equal(current.scheduleChanges[1].effectiveDate, '2027-01-04')
  assert.equal(current.scheduleChanges[1].weeklyTarget, undefined)
})

test('switching to a weekly schedule retains pending fixed weekdays and saved quantity snapshots', async () => {
  const owner = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 8 })).habit
  current = await patch(owner, current, { weekdays: [6] })
  current = await patch(owner, current, { weeklyTarget: 3 })
  assert.equal(current.scheduleChanges[0].effectiveDate, '2026-12-26')
  assert.deepEqual(current.scheduleChanges[0].weekdays, [6])
  assert.equal(current.scheduleChanges[1].effectiveDate, '2026-12-28')
  assert.equal(current.scheduleChanges[1].weeklyTarget, 3)
  clock = new Date('2026-12-27T10:00:00Z')
  await log(owner, current, '2026-12-27', { amount: 20 }, 409)
  const result = await log(owner, current, '2026-12-25', { amount: 25 })
  assert.equal(result.checkIn.target, 20)
  assert.equal(result.checkIn.busyDayTarget, 5)
})

test('weekly targets reject fractions, out-of-range goals, and combined weekday restrictions', async () => {
  const owner = await account()
  for (const values of [
    { weeklyTarget: 0 }, { weeklyTarget: 8 }, { weeklyTarget: 1.5 },
    { weeklyTarget: 3, weekdays: [1, 3, 5] },
  ]) {
    expectStatus(await api('/api/habits', { method: 'POST', cookie: owner.cookie, body: { name: 'Invalid weekly goal', ...values } }), 400)
  }
  assert.equal(await database.habit.count(), 0)
})

test('planned daily pauses reject check-ins and resume prospectively without changing quantity history', async () => {
  const owner = await account()
  let current = await habit(owner, { tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 })
  current = (await log(owner, current, '2026-12-25', { amount: 8 })).habit
  await pause(owner, current, '2026-12-25', '2026-12-27', 400)
  await pause(owner, current, '2026-12-28', '2026-12-26', 400)
  current = await pause(owner, current, '2026-12-26', '2026-12-29')
  current = await patch(owner, current, { name: 'Reading after a break' })
  assert.equal(current.pauses[0].endDate, '2026-12-29')
  clock = new Date('2026-12-26T10:00:00Z')
  await log(owner, current, '2026-12-26', { amount: 20 }, 409)
  current = await endPause(owner, current, '2026-12-26')
  assert.equal(current.pauses[0].endDate, '2026-12-26')
  clock = new Date('2026-12-27T10:00:00Z')
  current = (await log(owner, current, '2026-12-27', { amount: 25 })).habit
  await endPause(owner, current, '2026-12-26', 400)
  const corrected = await log(owner, current, '2026-12-25', { amount: 15 })
  assert.equal(corrected.checkIn.target, 20)
  assert.equal(corrected.checkIn.busyDayTarget, 5)
})

test('weekly pauses and early resumption preserve complete weeks across the year boundary', async () => {
  const owner = await account()
  let current = await habit(owner, { weeklyTarget: 3 })
  await pause(owner, current, '2026-12-28', '2026-12-30', 400)
  current = await pause(owner, current, '2026-12-28', '2027-01-10')
  clock = new Date('2026-12-30T10:00:00Z')
  await log(owner, current, '2026-12-30', { completed: true }, 409)
  current = await endPause(owner, current, '2026-12-28')
  assert.equal(current.pauses[0].endDate, '2027-01-03')
  clock = new Date('2027-01-04T10:00:00Z')
  const renewed = expectStatus(await api('/api/auth/login', {
    method: 'POST', body: { email: owner.body.user.email, password },
  }), 200)
  await log(renewed, current, '2027-01-04', { completed: true })
})

test('pause routes enforce ownership and revisions, reject overlaps, and guard schedule conversions', async () => {
  const owner = await account()
  const other = await account()
  const original = await habit(owner)
  expectStatus(await api(`/api/habits/${original.id}/pauses`, {
    method: 'POST', cookie: owner.cookie, body: { startDate: '2026-12-26', endDate: '2026-12-30' },
  }), 428)
  let current = await pause(owner, original, '2026-12-26', '2026-12-30')
  await pause(owner, original, '2027-01-02', '2027-01-03', 412)
  await pause(other, current, '2027-01-02', '2027-01-03', 404)
  await endPause(other, current, '2026-12-26', 404)
  await pause(owner, current, '2026-12-30', '2027-01-03', 400)
  expectStatus(await api(`/api/habits/${current.id}`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body: { weeklyTarget: 3 },
  }), 409)
  current = await endPause(owner, current, '2026-12-26')
  assert.equal(current.pauses, undefined)
  current = await patch(owner, current, { weeklyTarget: 3 })
  assert.equal(current.scheduleChanges[0].weeklyTarget, 3)
})

test('pause start guards follow the account date rather than the server date', async () => {
  clock = new Date('2026-12-25T11:30:00Z')
  const ahead = await account({ timeZone: 'Pacific/Kiritimati' })
  const behind = await account({ timeZone: 'Pacific/Honolulu' })
  const aheadHabit = await habit(ahead)
  const behindHabit = await habit(behind)
  await pause(ahead, aheadHabit, '2026-12-26', '2026-12-27', 400)
  const saved = await pause(behind, behindHabit, '2026-12-26', '2026-12-27')
  assert.equal(saved.pauses[0].startDate, '2026-12-26')
})

test('archive gaps reject new records while existing history remains correctable', async () => {
  const owner = await account()
  let current = await habit(owner)
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  current = expectStatus(await api(`/api/habits/${current.id}/archive`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body: { archived: true },
  }), 200).body.habit
  current = (await log(owner, current, '2026-12-25', { completed: true })).habit
  clock = new Date('2026-12-27T10:00:00Z')
  current = expectStatus(await api(`/api/habits/${current.id}/archive`, {
    method: 'PATCH', cookie: owner.cookie, revision: current.revision, body: { archived: false },
  }), 200).body.habit
  await log(owner, current, '2026-12-26', { completed: true }, 409)
  current = (await log(owner, current, '2026-12-27', { completed: true })).habit
  expectStatus(await api(`/api/habits/${current.id}`, { method: 'DELETE', cookie: owner.cookie, revision: current.revision }), 204)
  assert.equal(await database.habit.count(), 0)
  assert.equal(await database.checkIn.count(), 0)
  assert.equal(await database.habitActivityChange.count(), 0)
})

test('creation and future-date guards follow the account time zone, not the server', async () => {
  clock = new Date('2026-12-25T11:30:00Z')
  const ahead = await account({ timeZone: 'Pacific/Kiritimati' })
  const behind = await account({ timeZone: 'Pacific/Honolulu' })
  const aheadHabit = await habit(ahead)
  const behindHabit = await habit(behind)
  assert.equal(aheadHabit.startDate, '2026-12-26')
  assert.equal(behindHabit.startDate, '2026-12-25')
  await log(ahead, aheadHabit, '2026-12-26', { completed: true })
  await log(behind, behindHabit, '2026-12-26', { completed: true }, 400)
  await log(behind, behindHabit, '2026-12-25', { completed: true })
})

test('paginated lists expose only owned data and validate date ranges', async () => {
  const owner = await account()
  const first = await habit(owner, { name: 'First' })
  const second = await habit(owner, { name: 'Second' })
  await log(owner, first, '2026-12-25', { completed: true })
  await log(owner, second, '2026-12-25', { completed: true })
  const page = expectStatus(await api('/api/habits?limit=1', { cookie: owner.cookie }), 200).body
  assert.equal(page.habits.length, 1)
  assert.equal(page.nextOffset, 1)
  const next = expectStatus(await api('/api/habits?limit=1&offset=1', { cookie: owner.cookie }), 200).body
  assert.equal(next.hasMore, false)
  assert.notEqual(page.habits[0].id, next.habits[0].id)
  const history = expectStatus(await api('/api/check-ins?from=2026-12-25&to=2026-12-25&limit=1', { cookie: owner.cookie }), 200).body
  assert.equal(history.checkIns.length, 1)
  assert.equal(history.nextOffset, 1)
  for (const path of [
    '/api/habits?limit=501', '/api/habits/not-a-uuid',
    '/api/check-ins?from=2026-12-26&to=2026-12-25',
    '/api/check-ins?from=2020-01-01&to=2026-12-25',
    '/api/check-ins?from=0000-01-01&to=0000-01-01',
  ]) expectStatus(await api(path, { cookie: owner.cookie }), 400)
})

test('account sessions and habit history survive an HTTP server restart', async () => {
  const owner = await account()
  const current = await habit(owner)
  await log(owner, current, '2026-12-25', { completed: true })
  expectStatus(await api('/api/auth/settings', {
    method: 'PATCH', cookie: owner.cookie, body: { expectedTimeZone: 'UTC', timeZone: 'Pacific/Kiritimati' },
  }), 200)
  await close(server)
  authStore.shutdown()
  apiStore.shutdown()
  await startApi()
  expectStatus(await api('/api/health'), 200)
  assert.equal(expectStatus(await api('/api/auth/me', { cookie: owner.cookie }), 200).body.user.timeZone, 'Pacific/Kiritimati')
  const saved = expectStatus(await api(`/api/habits/${current.id}`, { cookie: owner.cookie }), 200)
  assert.equal(saved.body.habit.revision, 1)
  const history = expectStatus(await api('/api/check-ins?from=2026-12-25&to=2026-12-25', { cookie: owner.cookie }), 200)
  assert.equal(history.body.checkIns.length, 1)
})

test('the real API entrypoint serves persisted accounts and check-ins', async () => {
  clock = new Date()
  const owner = await account()
  const current = await habit(owner)
  await log(owner, current, current.startDate, { completed: true })
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const port = await unusedPort()
  const child = spawn(process.execPath, [path.join(root, 'server', 'index.js')], {
    cwd: root,
    env: {
      ...process.env, DATABASE_URL: temporary.connectionString, SESSION_SECRET: secret,
      APP_ORIGIN: origin, API_PORT: String(port), NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    const [output] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15_000) })
    assert.match(output.toString(), /Daywell API listening/)
    const url = `http://127.0.0.1:${port}`
    expectStatus(await api('/api/health', { url }), 200)
    expectStatus(await api('/api/auth/me', { url, cookie: owner.cookie }), 200)
    const history = expectStatus(await api(`/api/check-ins?from=${current.startDate}&to=${current.startDate}`, {
      url, cookie: owner.cookie,
    }), 200)
    assert.equal(history.body.checkIns.length, 1)
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
  }
})

test('production cookies are Secure and unexpected server errors do not reveal internals', async () => {
  const productionOrigin = 'https://daywell.example'
  const app = await createApp({ database, secret, origin: productionOrigin, production: true, now: () => new Date(clock) })
  const running = await listen(app)
  try {
    const owner = expectStatus(await api('/api/auth/signup', {
      url: running.url, requestOrigin: productionOrigin, method: 'POST',
      body: { email: 'production@example.test', password },
    }), 201)
    assert.match(owner.headers.get('set-cookie'), /;\s*Secure/i)
    assert.match(owner.headers.get('strict-transport-security'), /max-age=/i)
  } finally { await close(running.listener) }
  const brokenApp = await createApp({
    database: { $queryRaw: () => { throw new Error('private database connection details') } },
    secret, origin,
  })
  const broken = await listen(brokenApp)
  try {
    const result = expectStatus(await api('/api/health', { url: broken.url }), 500)
    assert.doesNotMatch(JSON.stringify(result.body), /private|database|stack/i)
  } finally { await close(broken.listener) }
})
