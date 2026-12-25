import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'
test.use({ timezoneId: 'Asia/Kolkata' })

async function createHabit(page, { weekly = false, time = '2026-12-25T06:00:00Z' } = {}) {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/')
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Take a walk')
  if (weekly) await page.getByLabel('Schedule type').selectOption('weekly')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function managePauses(page) {
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Manage pauses for Take a walk', exact: true }).click()
}

async function planPause(page, start, end) {
  await page.getByLabel('Pause from', { exact: true }).fill(start)
  await page.getByLabel('Through (last paused day)', { exact: true }).fill(end)
  await page.getByRole('button', { name: 'Save pause', exact: true }).click()
}

function savedTracker(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

test('daily pauses persist, exclude due dates, and early resumption keeps the paused history', async ({ page }) => {
  await createHabit(page)
  await page.getByRole('button', { name: 'Mark Take a walk complete', exact: true }).click()
  await managePauses(page)
  await planPause(page, '2026-12-26', '2026-12-29')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Your habits', exact: true })).toContainText('Next pause: 2026-12-26 to 2026-12-29')
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByText('1 habit is on a planned pause today.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark Take a walk complete', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Take a walk on 2026-12-26: Paused', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Weekly summary', exact: true })).toContainText('1 / 1')
  await managePauses(page)
  await page.getByRole('button', { name: 'End pause starting 2026-12-26 early', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await savedTracker(page)).habits[0].pauses).toEqual([{ startDate: '2026-12-26', endDate: '2026-12-26' }])
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Mark Take a walk complete', exact: true }).click()
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Take a walk on 2026-12-26: Paused', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Take a walk on 2026-12-27: Full completion', exact: true })).toBeVisible()
})

test('weekly pauses require complete weeks and resume on Monday without a failed-week label', async ({ page }) => {
  await createHabit(page, { weekly: true })
  await managePauses(page)
  await planPause(page, '2026-12-28', '2026-12-30')
  await expect(page.getByRole('alert')).toContainText('complete Monday-to-Sunday weeks')
  await planPause(page, '2026-12-28', '2027-01-10')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.clock.fastForward(5 * 24 * 60 * 60 * 1000)
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('Paused this week; no goal due.')
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).not.toContainText('Weekly goal not met')
  await managePauses(page)
  await expect(page.getByRole('button', { name: 'End pause starting 2026-12-28 early', exact: true })).toHaveText('Resume from 2027-01-04')
  await page.getByRole('button', { name: 'End pause starting 2026-12-28 early', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.clock.fastForward(5 * 24 * 60 * 60 * 1000)
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Your flexible weekly habits', exact: true })).toContainText('0 / 3 completed days')
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Flexible weekly goals', exact: true })).toContainText('Paused this week; no goal due.')
})

test('overlapping pauses and incompatible weekly conversions are refused; upcoming pauses can be cancelled', async ({ page }) => {
  await createHabit(page)
  await managePauses(page)
  await planPause(page, '2026-12-26', '2026-12-30')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await managePauses(page)
  await planPause(page, '2026-12-30', '2027-01-01')
  await expect(page.getByRole('alert')).toContainText('non-overlapping')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await page.getByRole('button', { name: 'Edit habit: Take a walk', exact: true }).click()
  await page.getByLabel('Schedule type').selectOption('weekly')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('complete Monday-to-Sunday weeks')
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await managePauses(page)
  await page.getByRole('button', { name: 'Cancel pause starting 2026-12-26', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await savedTracker(page)).habits[0].pauses).toEqual([])
  await page.getByRole('button', { name: 'Edit habit: Take a walk', exact: true }).click()
  await page.getByLabel('Schedule type').selectOption('weekly')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('failed pause saves retain original data and invalid saved ranges never get overwritten', async ({ page }) => {
  await createHabit(page)
  const original = JSON.stringify(await savedTracker(page))
  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem
    window.failPauseSave = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failPauseSave) throw new DOMException('Storage full', 'QuotaExceededError')
      return originalSetItem.call(this, key, value)
    }
  })
  await managePauses(page)
  await planPause(page, '2026-12-26', '2026-12-28')
  await expect(page.getByRole('alert')).toContainText('Your changes could not be saved')
  expect(JSON.stringify(await savedTracker(page))).toBe(original)
  await page.evaluate(() => { window.failPauseSave = false })
  await page.getByRole('button', { name: 'Save pause', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const invalid = await savedTracker(page)
  invalid.habits[0].pauses.push({ startDate: '2026-12-27', endDate: '2026-12-30' })
  const raw = JSON.stringify(invalid)
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: storageKey, raw })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Saved habits could not be read safely')
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(raw)
})

test('a pause form opened before midnight cannot retroactively pause the new day', async ({ page }) => {
  await createHabit(page)
  await managePauses(page)
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('button', { name: 'Save pause', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('A new day has started')
  expect((await savedTracker(page)).habits[0].pauses).toBeUndefined()
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await managePauses(page)
  await expect(page.getByLabel('Pause from', { exact: true })).toHaveValue('2026-12-27')
})

test.describe('daylight-saving pause dates', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })
  test('a Sunday pause spans the repeated hour and resumes on the next calendar date', async ({ page }) => {
    await createHabit(page, { time: '2026-11-01T06:30:00Z' })
    await managePauses(page)
    await planPause(page, '2026-11-01', '2026-11-01')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.clock.fastForward(3.5 * 60 * 60 * 1000)
    await page.getByRole('link', { name: 'Today', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Mark Take a walk complete', exact: true })).toHaveCount(0)
    await page.clock.fastForward(24 * 60 * 60 * 1000)
    await page.getByRole('button', { name: 'Mark Take a walk complete', exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByRole('link', { name: 'Week', exact: true }).click()
    await page.getByRole('button', { name: 'Previous week', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Take a walk on 2026-11-01: Paused', exact: true })).toBeDisabled()
  })
})
