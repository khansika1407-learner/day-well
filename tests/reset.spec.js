import { test, expect } from '@playwright/test'

const key = 'daywell.habits.v1'
const habit = {
  id: 'read', name: 'Read a book', description: '', category: 'Learning', period: 'Evening',
  icon: 'read', tone: 'amber', archived: false, tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5,
  startDate: '2026-12-01', weekdays: [1, 2, 3, 4, 5, 6, 0],
}
const checkIns = [{ habitId: habit.id, date: '2026-12-24', amount: 20, target: 20, busyDayTarget: 5, unit: 'pages' }]

async function seed(page, extra = {}, time = '2026-12-25T10:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/#reset')
  await expect(page.getByRole('heading', { name: 'A gentle weekly reset', exact: true })).toBeVisible()
  await page.evaluate(({ key, habit, checkIns, extra }) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, timeZone: 'UTC', habits: [habit], checkIns, ...extra }))
  }, { key, habit, checkIns, extra })
  await page.reload()
  await expect(page.getByLabel('Routine adjustment', { exact: true })).toBeVisible()
}
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)

async function previewQuantity(page) {
  await page.getByLabel('What got in the way?', { exact: false }).fill('My timetable was busy.')
  await page.getByLabel('Routine adjustment', { exact: true }).selectOption('read')
  await page.getByLabel('New normal target (pages)', { exact: true }).fill('10')
  await page.getByLabel('New busy-day target (optional)', { exact: true }).fill('3')
  await page.getByRole('button', { name: 'Preview weekly reset', exact: true }).click()
}

test('a reset previews before an atomic save, edits one review per week, and preserves dated history', async ({ page }) => {
  await seed(page)
  const original = await saved(page)
  await previewQuantity(page)
  await expect(page.getByRole('region', { name: 'Review your weekly reset', exact: true })).toContainText('Effective from 2026-12-26')
  expect(await saved(page)).toEqual(original)
  await page.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Weekly reset saved')
  let current = await saved(page)
  expect(current.reviews).toHaveLength(1)
  expect(current.habits[0].target).toBe(20)
  expect(current.habits[0].targetChanges[0].target).toBe(10)
  expect(current.checkIns).toEqual(original.checkIns)
  await page.reload()
  await expect(page.getByLabel('What got in the way?', { exact: false })).toHaveValue('My timetable was busy.')
  await page.getByLabel('What got in the way?', { exact: false }).fill('A revised note, not another adjustment.')
  await page.getByRole('button', { name: 'Preview weekly reset', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  current = await saved(page)
  expect(current.reviews).toHaveLength(1)
  expect(current.reviews[0].revision).toBe(1)
  expect(current.reviews[0].adjustment.effectiveDate).toBe('2026-12-26')
  expect(current.habits[0].targetChanges).toHaveLength(1)
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Another habit')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  expect((await saved(page)).reviews).toEqual(current.reviews)
  await page.getByRole('link', { name: 'Weekly reset', exact: true }).click()
  await page.clock.fastForward(3 * 86_400_000)
  await expect(page.getByText('Week starting 2026-12-21', { exact: true })).toBeVisible()
  await expect(page.getByLabel('What got in the way?', { exact: false })).toHaveValue('')
})

test('weekly reset frequency changes start next Monday and preserve pending quantity targets', async ({ page }) => {
  const weekly = { ...habit, weeklyTarget: 3, targetChanges: [{ effectiveDate: '2026-12-26', target: 30, busyDayTarget: 10 }] }
  await seed(page, { habits: [weekly] })
  await page.getByLabel('Routine adjustment', { exact: true }).selectOption('read')
  await page.getByLabel('New days per week', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Preview weekly reset', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Review your weekly reset', exact: true })).toContainText('Effective from 2026-12-28')
  await page.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  const current = await saved(page)
  expect(current.habits[0].scheduleChanges[0].weeklyTarget).toBe(2)
  expect(current.habits[0].weeklyTarget).toBe(3)
  expect(current.habits[0].targetChanges).toEqual(weekly.targetChanges)
})

test('failed and stale browser saves cannot partially apply a reset or overwrite a newer review', async ({ page, context }) => {
  await seed(page)
  const other = await context.newPage()
  await other.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
  await other.goto('/#reset')
  await expect(other.getByLabel('Routine adjustment', { exact: true })).toBeVisible()
  const original = await saved(page)
  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    window.failResetSave = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failResetSave) throw new DOMException('Storage full', 'QuotaExceededError')
      return write.call(this, key, value)
    }
  })
  await previewQuantity(page)
  await page.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('could not be saved')
  expect(await saved(page)).toEqual(original)
  await page.evaluate(() => { window.failResetSave = false })
  await page.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Weekly reset saved')
  const newer = await saved(page)
  await other.getByLabel('What got in the way?', { exact: false }).fill('Stale note')
  await other.getByRole('button', { name: 'Preview weekly reset', exact: true }).click()
  await other.getByRole('button', { name: 'Confirm weekly reset', exact: true }).click()
  await expect(other.getByRole('alert')).toContainText('another tab')
  expect(await saved(page)).toEqual(newer)
  await other.close()
})

test('a midnight rollover discards an outdated preview, and reset forms fit narrow screens', async ({ page }) => {
  await seed(page, {}, '2026-12-27T23:59:30Z')
  await previewQuantity(page)
  await page.setViewportSize({ width: 320, height: 900 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await page.locator('.reset-form').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await page.clock.fastForward(60_000)
  await expect(page.getByRole('button', { name: 'Confirm weekly reset', exact: true })).toHaveCount(0)
  await expect(page.getByText(/2026-12-22 to 2026-12-28, including today/)).toBeVisible()
  expect((await saved(page)).reviews).toBeUndefined()
})
