import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
})

async function signup(page) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: 'New here? Create an account' }).click()
  await page.getByLabel('Email address').fill(`${randomUUID()}@example.test`)
  await page.getByLabel('Password', { exact: true }).fill('A long test password only!')
  await page.getByLabel('Confirm password', { exact: true }).fill('A long test password only!')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('note')).toContainText('Account storage:')
}

async function preview(page) {
  await page.getByRole('button', { name: 'Suggest a habit', exact: true }).click()
  await page.getByLabel('Your goal', { exact: true }).fill('  Read more books  ')
  await page.getByLabel('Preferred time', { exact: true }).selectOption('Night')
  await page.getByRole('button', { name: 'Preview suggestion inputs', exact: true }).click()
}

async function generate(page) {
  await page.getByLabel('I agree to send only these inputs to Google Gemini.', { exact: true }).check()
  await page.getByRole('button', { name: 'Generate habit suggestions', exact: true }).click()
}

test('Browser-only and unconfigured Account modes never generate suggestions and keep manual creation available', async ({ page }) => {
  let posts = 0
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().includes('/api/ai/')) posts += 1 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Suggest a habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Available in Account mode only.')
  await expect(page.getByLabel('Your goal', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await signup(page)
  await page.route('**/api/ai/habit-suggestions', (route) => route.fulfill({ json: { enabled: false } }))
  await page.getByRole('button', { name: 'Suggest a habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Gemini is not configured on this server.')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await expect(page.getByLabel('Habit name', { exact: false })).toBeVisible()
  expect(posts).toBe(0)
})

test('consented inputs generate reviewable drafts; cancelling saves nothing and explicit edited confirmation creates once', async ({ page }) => {
  await page.goto('/')
  await signup(page)
  const saved = await page.evaluate(() => JSON.stringify(localStorage))
  const before = await (await page.request.get('/api/habits')).json()
  const requests = []
  let saves = 0
  page.on('request', (request) => {
    if (request.method() !== 'POST') return
    if (request.url().endsWith('/api/ai/habit-suggestions')) requests.push(request.postDataJSON())
    if (request.url().endsWith('/api/habits')) saves += 1
  })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await preview(page)
    await expect(page.getByRole('region', { name: 'Review the data sent to Gemini', exact: true })).toContainText('"goal": "Read more books"')
    await expect(page.getByRole('button', { name: 'Generate habit suggestions', exact: true })).toBeDisabled()
    expect(requests.length).toBe(attempt)
    await generate(page)
    await expect(page.getByRole('heading', { name: 'AI-generated habit ideas', exact: true })).toBeVisible()
    expect(requests[attempt]).toEqual({ consent: true, inputs: { goal: 'Read more books', period: 'Night', difficulty: '' } })
    expect(await (await page.request.get('/api/habits')).json()).toEqual(before)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(saved)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    expect(await page.getByRole('dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
    await page.getByRole('button', { name: 'Review suggestion: Read one page', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('AI-generated draft.')
    await expect(page.getByLabel('Habit name', { exact: false })).toHaveValue('Read one page')
    await expect(page.getByLabel('Time of day', { exact: true })).toHaveValue('Night')
    await expect(page.getByLabel('Tracking type', { exact: true })).toHaveValue('checkoff')
    expect(saves).toBe(0)
    if (!attempt) await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  }
  await page.getByLabel('Habit name', { exact: false }).fill('My edited reading idea')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'My edited reading idea', exact: true })).toBeVisible()
  expect(saves).toBe(1)
  const after = await (await page.request.get('/api/habits')).json()
  expect(after.habits).toHaveLength(1)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'My edited reading idea', exact: true })).toBeVisible()
})

test('editing inputs clears consent and a provider failure does not retry or block creating a habit normally', async ({ page }) => {
  await page.goto('/')
  await signup(page)
  await preview(page)
  await page.getByLabel('I agree to send only these inputs to Google Gemini.', { exact: true }).check()
  await page.getByLabel('A difficulty to consider', { exact: false }).fill('A changing timetable')
  await expect(page.getByRole('region', { name: 'Review the data sent to Gemini', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Preview suggestion inputs', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Generate habit suggestions', exact: true })).toBeDisabled()
  let posts = 0
  await page.route('**/api/ai/habit-suggestions', (route) => {
    if (route.request().method() === 'GET') return route.continue()
    posts += 1
    return route.fulfill({ status: 502, json: { error: 'AI is unavailable. You can still create a habit normally.' } })
  })
  await generate(page)
  await expect(page.getByRole('alert')).toContainText('AI is unavailable')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name', { exact: false }).fill('Manual habits still work')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Manual habits still work', exact: true })).toBeVisible()
  expect(posts).toBe(1)
})

test('closing a pending wizard discards even uncancellable late results across a session refresh', async ({ page }) => {
  await page.addInitScript(() => {
    const send = window.fetch
    window.fetch = (input, options) => options?.method === 'POST' && String(input).includes('/ai/habit-suggestions')
      ? send(input, { ...options, signal: undefined }) : send(input, options)
  })
  await page.goto('/')
  await signup(page)
  await preview(page)
  let finish
  let completed
  const handled = new Promise((resolve) => { completed = resolve })
  await page.route('**/api/ai/habit-suggestions', async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    await new Promise((resolve) => { finish = resolve })
    await route.fulfill({ json: { suggestions: [{ name: 'Old hidden idea', description: 'Old description', reason: 'Old reason' }] } })
    completed()
  })
  await generate(page)
  await expect.poll(() => typeof finish).toBe('function')
  const refreshed = page.waitForResponse('**/api/auth/me')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await refreshed
  await expect(page.getByRole('button', { name: 'Generating suggestions...', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  finish()
  await handled
  await page.unroute('**/api/ai/habit-suggestions')
  await page.getByRole('button', { name: 'Suggest a habit', exact: true }).click()
  await expect(page.getByLabel('Your goal', { exact: true })).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Old hidden idea', exact: true })).toHaveCount(0)
  expect((await (await page.request.get('/api/habits')).json()).habits).toHaveLength(0)
})

test('empty suggestions are explained honestly and model text is displayed as text, not markup', async ({ page }) => {
  await page.goto('/')
  await signup(page)
  await preview(page)
  let posts = 0
  await page.route('**/api/ai/habit-suggestions', (route) => {
    if (route.request().method() === 'GET') return route.continue()
    posts += 1
    return route.fulfill({ json: { suggestions: posts === 1 ? [] : [{
      name: '<b>Read one page</b>', description: '<img src=x onerror=alert(1)>', reason: 'An optional starting point.',
    }] } })
  })
  await generate(page)
  await expect(page.getByRole('dialog')).toContainText('No suitable suggestions this time.')
  await page.getByRole('button', { name: 'Generate habit suggestions', exact: true }).click()
  await expect(page.getByRole('heading', { name: '<b>Read one page</b>', exact: true })).toBeVisible()
  await expect(page.locator('.suggestion-results img, .suggestion-results b')).toHaveCount(0)
  expect((await (await page.request.get('/api/habits')).json()).habits).toHaveLength(0)
})

test('a calendar conflict hides the account wizard rather than exposing it in Browser-only mode', async ({ page }) => {
  await page.goto('/')
  await signup(page)
  await preview(page)
  await page.route('**/api/ai/habit-suggestions', (route) => {
    if (route.request().method() === 'GET') return route.continue()
    return route.fulfill({ status: 409, json: { error: 'The account calendar changed.', code: 'TIME_ZONE_CHANGED' } })
  })
  await generate(page)
  await expect(page.getByRole('heading', { name: 'Your account is safely hidden.', exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New habit', exact: true })).toHaveCount(0)
})
