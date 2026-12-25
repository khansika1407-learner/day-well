import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'
test.use({ timezoneId: 'Asia/Kolkata' })

async function openTracker(page, time = '2026-12-25T06:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/')
  await expect(page.getByRole('note')).toBeVisible()
}

async function createFlexible(page, { name = 'Flexible exercise', target = '3', quantity = false } = {}) {
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill(name)
  await page.getByLabel('Schedule type').selectOption('weekly')
  await page.getByLabel('Days per week', { exact: true }).fill(target)
  if (quantity) {
    await page.getByLabel('Tracking type').selectOption('quantity')
    await page.getByLabel('Unit', { exact: true }).fill('pages')
    await page.getByLabel('Normal target').fill('20')
    await page.getByLabel('Busy-day target').fill('5')
  }
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

function flexibleList(page) {
  return page.getByRole('list', { name: 'Your flexible weekly habits', exact: true })
}

function savedTracker(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

async function openWeek(page) {
  await page.getByRole('link', { name: 'Week', exact: true }).click()
}

test('flexible check-offs stay outside the daily ring, survive reload, and respect time filters', async ({ page }) => {
  await openTracker(page)
  await createFlexible(page)
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Daily walk')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await expect(flexibleList(page)).toContainText('1 / 3 completed days this week')
  await expect(page.getByRole('img', { name: "0% of today's habits fully completed", exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mark Daily walk complete', exact: true }).click()
  await expect(page.getByRole('img', { name: "100% of today's habits fully completed", exact: true })).toBeVisible()
  await page.reload()
  await expect(flexibleList(page)).toContainText('1 / 3 completed days this week')
  await page.getByRole('button', { name: 'Night', exact: true }).click()
  await expect(flexibleList(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'All habits', exact: true }).click()
  await page.getByRole('button', { name: 'Undo completion for Flexible exercise', exact: true }).click()
  await expect(flexibleList(page)).toContainText('0 / 3 completed days this week')
  expect((await savedTracker(page)).checkIns).toHaveLength(1)
  await openWeek(page)
  await expect(page.getByRole('region', { name: 'Weekly summary', exact: true })).toContainText('1 / 1')
  await expect(page.getByRole('button', { name: 'Flexible exercise on 2026-12-25: Open flexible day', exact: true })).toContainText('Open day')
})

test('weekly quantities count full dates once, not busy-day wins or repetitions', async ({ page }) => {
  await openTracker(page)
  await createFlexible(page, { name: 'Flexible reading', quantity: true })
  for (const [amount, expected] of [['8', '0 / 3'], ['100', '1 / 3'], ['0', '0 / 3']]) {
    await page.getByRole('button', { name: 'Record progress for Flexible reading', exact: true }).click()
    await page.getByLabel("Today's total (pages)", { exact: true }).fill(amount)
    await page.getByRole('button', { name: 'Save progress', exact: true }).click()
    await expect(flexibleList(page)).toContainText(`${expected} completed days this week`)
  }
  await openWeek(page)
  await expect(page.getByRole('region', { name: 'Weekly summary', exact: true })).toContainText('0 / 0')
  await page.getByRole('button', { name: 'Flexible reading on 2026-12-25: Open flexible day', exact: true }).click()
  await page.getByLabel('Total for this date (pages)', { exact: true }).fill('8')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('1 busy-day wins; 0 partial days')
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('0 / 3 completed days')
})

test('a Sunday start adjusts the first goal and restores the full goal on Monday', async ({ page }) => {
  await openTracker(page, '2026-12-27T06:00:00Z')
  await createFlexible(page)
  await expect(flexibleList(page)).toContainText('0 / 1 completed days this week')
  await expect(flexibleList(page)).toContainText('Short week: adjusted from 3 to 1 available days.')
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await expect(flexibleList(page)).toContainText('Weekly goal met. Extra days are optional.')
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await expect(flexibleList(page)).toContainText('0 / 3 completed days this week')
  await openWeek(page)
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('1 / 1 completed days')
  await page.getByRole('button', { name: 'Flexible exercise on 2026-12-27: Full completion', exact: true }).click()
  await page.getByLabel('Completed on this date', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('Weekly goal not met')
})

test('weekly edits wait until next Monday and metadata edits preserve the pending goal', async ({ page }) => {
  await openTracker(page)
  await createFlexible(page)
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await page.getByRole('button', { name: 'Edit habit: Flexible exercise', exact: true }).click()
  await page.getByLabel('Days per week', { exact: true }).fill('2')
  await expect(page.getByRole('dialog')).toContainText('Schedule changes start 2026-12-28')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(flexibleList(page)).toContainText('1 / 3 completed days this week')
  await page.getByRole('button', { name: 'Edit habit: Flexible exercise', exact: true }).click()
  await expect(page.getByLabel('Days per week', { exact: true })).toHaveValue('2')
  await page.getByLabel('Description').fill('Keep the pending weekly goal.')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await page.reload()
  await expect(flexibleList(page)).toContainText('1 / 3 completed days this week')
  await page.clock.fastForward(3 * 24 * 60 * 60 * 1000)
  await expect(flexibleList(page)).toContainText('0 / 2 completed days this week')
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await openWeek(page)
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('1 / 3 completed days')
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await expect(flexibleList(page)).toContainText('2 / 2 completed days this week')
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
  await expect(flexibleList(page)).toContainText('3 / 2 completed days this week')
})

test('invalid saved weekly rules are blocked without overwriting browser data', async ({ page }) => {
  await openTracker(page)
  await createFlexible(page)
  const saved = await savedTracker(page)
  saved.habits[0].scheduleChanges = [{ effectiveDate: '2026-12-26', weekdays: [1, 2, 3, 4, 5, 6, 0], weeklyTarget: 2 }]
  const invalid = JSON.stringify(saved)
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: storageKey, value: invalid })
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'New habit', exact: true })).toBeDisabled()
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(invalid)
})

test.describe('daylight-saving calendar dates', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })
  test('a repeated hour does not add a day or alter weekly goals', async ({ page }) => {
    await openTracker(page, '2026-11-01T06:30:00Z')
    await createFlexible(page, { target: '7' })
    await expect(flexibleList(page)).toContainText('0 / 2 completed days this week')
    await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
    await page.clock.fastForward(3.5 * 60 * 60 * 1000)
    await expect(flexibleList(page)).toContainText('1 / 2 completed days this week')
    await page.getByRole('button', { name: 'Mark Flexible exercise complete', exact: true }).click()
    await expect(flexibleList(page)).toContainText('2 / 2 completed days this week')
    expect((await savedTracker(page)).checkIns.map((entry) => entry.date)).toEqual(['2026-10-31', '2026-11-01'])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
})
