import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GoogleGenAI } from '@google/genai'
import { createWeeklyReporter } from '../weeklyReport.js'

const inputs = { goal: 'Make time for reading', period: 'Night', difficulty: 'A changing timetable' }
const result = { suggestions: [{
  name: 'Read one page', description: 'Open a book and read a page when it suits you.',
  reason: 'A small starting point can fit around a changing timetable.',
}] }

test('habit suggestions use the official SDK with only the explicitly supplied inputs and no tools', async () => {
  const calls = []
  const client = new GoogleGenAI({
    apiKey: 'test-only-not-a-real-key', vertexai: false,
    httpOptions: { retryOptions: { attempts: 1 }, timeout: 8000, fetch: async (url, options) => {
      calls.push(JSON.parse(options.body))
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(result) }] }, finishReason: 'STOP' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    } },
  })
  const provider = createWeeklyReporter({ apiKey: 'test-only', client })
  assert.deepEqual(await provider.suggest(inputs), result)
  assert.deepEqual(JSON.parse(calls[0].contents[0].parts[0].text), inputs)
  assert.equal(calls[0].tools, undefined)
  await assert.rejects(provider.suggest({ ...inputs, notes: 'PRIVATE saved note' }))
  await assert.rejects(provider.suggest({ ...inputs, goal: 'x'.repeat(241) }))
  await assert.rejects(provider.suggest({ ...inputs, period: 'Whenever' }))
  assert.equal(calls.length, 1)
})

test('suggestions reject malformed, blocked, duplicated, oversized, and excessive proposals but allow no suitable ideas', async () => {
  for (const response of [
    { candidates: [{ finishReason: 'SAFETY' }], text: JSON.stringify(result) },
    { candidates: [{ finishReason: 'MAX_TOKENS' }], text: JSON.stringify(result) },
    { candidates: [{ finishReason: 'STOP' }], text: 'not JSON' },
    ...[
      { suggestions: Array.from({ length: 4 }, () => result.suggestions[0]) },
      { suggestions: [result.suggestions[0], { ...result.suggestions[0], name: 'READ ONE PAGE' }] },
      { suggestions: [{ ...result.suggestions[0], name: 'x'.repeat(81) }] },
      { suggestions: [{ ...result.suggestions[0], target: 20 }] },
    ].map((value) => ({ candidates: [{ finishReason: 'STOP' }], text: JSON.stringify(value) })),
  ]) {
    const provider = createWeeklyReporter({ apiKey: 'test-only', client: { models: { generateContent: async () => response } } })
    await assert.rejects(provider.suggest(inputs))
  }
  const provider = createWeeklyReporter({
    apiKey: 'test-only',
    client: { models: { generateContent: async () => ({ candidates: [{ finishReason: 'STOP' }], text: '{"suggestions":[]}' }) } },
  })
  assert.deepEqual(await provider.suggest(inputs), { suggestions: [] })
})
