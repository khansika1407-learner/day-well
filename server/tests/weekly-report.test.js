import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GoogleGenAI } from '@google/genai'
import { createWeeklyReporter } from '../weeklyReport.js'
import { getReportTotals } from '../../src/utils/reportTotals.js'

const report = {
  summary: 'You made room for your routine.',
  wins: ['A full target was recorded.'],
  reflection: 'An open day still has room for progress.',
  nextStep: 'Consider a manageable time slot for your next attempt.',
}
const totals = getReportTotals({
  expected: 7, completed: 3, busyDay: 1, partial: 1, closedUnrecorded: 1,
  weeklyCompleted: 2, weeklyBusyDay: 1, weeklyPartial: 0,
  weeklyGoals: [
    { name: 'Private habit', id: 'private-id', target: 3, met: false },
    { name: 'Private paused habit', target: 0, met: true },
  ],
  note: 'Private note', email: 'private@example.test', date: '2026-12-25',
  timeZone: 'Pacific/Kiritimati', checkIns: [{ habitId: 'private-id', date: '2026-12-25', amount: 42 }],
})

test('the official SDK sends a bounded, structured, counts-only request using a controlled local transport', async () => {
  assert.deepEqual(totals, {
    reviewDays: 7, todayInProgress: true,
    fixedDay: { expected: 7, full: 3, busyDay: 1, partial: 1, closedUnrecorded: 1 },
    flexibleRecordedDates: { full: 2, busyDay: 1, partial: 0 },
    currentCalendarWeek: { goals: 1, goalsMet: 0, goalsStillOpen: 1 },
  })
  const calls = []
  const client = new GoogleGenAI({
    apiKey: 'test-only-not-a-real-key', vertexai: false,
    httpOptions: {
      retryOptions: { attempts: 1 }, timeout: 8000,
      fetch: async (url, options) => {
        calls.push({ url: String(url), body: JSON.parse(options.body) })
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(report) }] }, finishReason: 'STOP' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    },
  })
  const reporter = createWeeklyReporter({ apiKey: 'test-only-not-a-real-key', client })
  assert.deepEqual(await reporter.generate(totals), report)
  assert.equal(calls.length, 1)
  assert.ok(calls[0].url.endsWith('models/gemini-3.8-flash:generateContent'))
  assert.deepEqual(JSON.parse(calls[0].body.contents[0].parts[0].text), totals)
  assert.equal(calls[0].body.generationConfig.maxOutputTokens, 1024)
  assert.equal(calls[0].body.tools, undefined)
  assert.equal(JSON.stringify(calls).includes('Private'), false)
  assert.equal(JSON.stringify(calls).includes('private@example.test'), false)
  assert.equal(JSON.stringify(calls).includes('2026-12-25'), false)
})

test('missing configuration stays disabled and invalid, numerical, blocked, or oversized outputs are rejected', async () => {
  assert.equal(createWeeklyReporter(), null)
  assert.equal(createWeeklyReporter({ apiKey: 'test-only', model: 'https://invalid.example' }), null)
  for (const response of [
    { candidates: [{ finishReason: 'SAFETY' }], text: JSON.stringify(report) },
    { candidates: [{ finishReason: 'STOP' }], text: 'not JSON' },
    { candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({ ...report, summary: 'You achieved 99%.' }) },
    { candidates: [{ finishReason: 'STOP' }], text: JSON.stringify({ ...report, nextStep: 'x'.repeat(7000) }) },
  ]) {
    const reporter = createWeeklyReporter({ apiKey: 'test-only', client: { models: { generateContent: async () => response } } })
    await assert.rejects(reporter.generate(totals))
  }
})
