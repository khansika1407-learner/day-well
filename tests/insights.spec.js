import { test, expect } from '@playwright/test'

const key = 'daywell.habits.v1'
const base = {
  id: 'walk', name: 'Walk outside', description: '', category: 'Movement', period: 'Morning',
  icon: 'move', tone: 'orange', archived: false, tracking: 'checkoff',
  startDate: '2026-12-18', weekdays: [1, 2, 3, 4, 5, 6, 0],
}
const entries = (habitId, ...dates) => dates.map((date) => ({ habitId, date }))

async function seed(page, habits, checkIns, time = '2026-12-25T10:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/#insights')
  await expect(page.getByRole('heading', { name: 'Your story is just beginning.' })).toBeVisible()
  await page.evaluate(({ key, habits, checkIns }) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, timeZone: 'UTC', habits, checkIns }))
  }, { key, habits, checkIns })
  await page.reload()
  await expect(page.getByRole('list', { name: 'Habit streaks' })).toBeVisible()
}

function row(page, name) {
  return page.getByRole('list', { name: 'Habit streaks', exact: true }).getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
}

test('Insights shows honest daily, weekly, archived, and insufficient-history streaks without changing saved data', async ({ page }) => {
  const weekly = { ...base, id: 'weekly', name: 'Flexible exercise', startDate: '2026-12-14', weeklyTarget: 3 }
  const archived = { ...base, id: 'archived', name: 'An archived routine', archived: true,
    activeChanges: [{ effectiveDate: '2026-12-21', active: false }],
  }
  const pending = { ...base, id: 'future', name: 'Tomorrow routine', startDate: '2026-12-26' }
  await seed(page, [base, weekly, archived, pending], [
    ...entries('walk', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-23', '2026-12-24'),
    ...entries('weekly', '2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21', '2026-12-23'),
    ...entries('archived', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-24'),
  ])
  const original = await page.evaluate((key) => localStorage.getItem(key), key)
  await expect(row(page, 'Walk outside')).toContainText('Current streak2 days')
  await expect(row(page, 'Walk outside')).toContainText('Longest daily streak3 days')
  await expect(row(page, 'Flexible exercise')).toContainText('Current streak1 week')
  await expect(row(page, 'An archived routine')).toContainText('Archived')
  await expect(row(page, 'An archived routine')).toContainText('Current streak3 days')
  await expect(row(page, 'Tomorrow routine')).toContainText('No scheduled opportunities yet')
  await expect(page.getByRole('group', { name: 'Scrollable 90-day progress heatmap', exact: true }).getByRole('button')).toHaveCount(90)
  await page.locator('[data-date="2026-12-23"]').click()
  await expect(page.getByRole('status')).toContainText('Flexible habits: 1 full')
  await expect(page.getByRole('region', { name: 'Compare completed weeks', exact: true })).toContainText('Not enough data')
  await expect(page.getByRole('list', { name: 'Category summaries', exact: true })).toContainText('Movement')
  await expect(page.getByRole('list', { name: 'Per-habit summaries', exact: true })).toContainText('Walk outside')
  await expect(page).toHaveTitle('Insights · Daywell')
  await page.reload()
  await expect(row(page, 'Walk outside')).toContainText('Current streak2 days')
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(original)
})

test('historical corrections and new full completions immediately recalculate streaks', async ({ page }) => {
  await seed(page, [base], entries('walk', '2026-12-23', '2026-12-24'))
  await expect(row(page, 'Walk outside')).toContainText('Current streak2 days')
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await page.getByRole('button', { name: 'Walk outside on 2026-12-23: Full completion', exact: true }).click()
  await page.getByLabel('Completed on this date', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await page.getByRole('link', { name: 'Insights', exact: true }).click()
  await expect(row(page, 'Walk outside')).toContainText('Current streak1 day')
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  await page.getByRole('link', { name: 'Insights', exact: true }).click()
  await expect(row(page, 'Walk outside')).toContainText('Current streak2 days')
  await expect(row(page, 'Walk outside')).toContainText('Longest daily streak2 days')
})

test('time-zone changes recalculate streaks without counting future-relative records or rewriting history', async ({ page }) => {
  await seed(page, [base], entries('walk', '2026-12-24', '2026-12-25'), '2026-12-25T09:00:00Z')
  await expect(row(page, 'Walk outside')).toContainText('Current streak2 days')
  const original = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).checkIns, key)
  for (const [zone, count] of [['Pacific/Honolulu', '1 day'], ['UTC', '2 days']]) {
    await page.getByRole('button', { name: 'Time-zone settings', exact: true }).click()
    await page.getByLabel('Tracking time zone', { exact: true }).selectOption(zone)
    await page.getByRole('button', { name: 'Preview change', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
    await expect(row(page, 'Walk outside')).toContainText(`Current streak${count}`)
  }
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).checkIns, key)).toEqual(original)
})

test('Insights stays within narrow screens and an unfinished day only breaks the streak after midnight', async ({ page }) => {
  const longName = 'A very long but meaningful daily habit name that still fits'
  await seed(page, [{ ...base, name: longName }], entries('walk', '2026-12-24'), '2026-12-25T23:59:30Z')
  await expect(row(page, longName)).toContainText('Current streak1 day')
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const card = row(page, longName)
    expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
  await page.clock.fastForward(60_000)
  await expect(row(page, longName)).toContainText('Current streak0 days')
  await expect(row(page, longName)).toContainText('Longest daily streak1 day')
})
