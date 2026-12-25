import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'
const walk = {
  id: 'walk', name: 'Walk outside', description: '', category: 'Movement', period: 'Morning',
  icon: 'move', tone: 'orange', archived: false, tracking: 'checkoff',
  startDate: '2026-10-26', weekdays: [1, 2, 3, 4, 5, 6, 0],
}
test.use({ timezoneId: 'Asia/Kolkata' })

async function seed(page, data = { habits: [walk] }, time = '2026-12-25T10:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/')
  await expect(page.getByRole('note')).toBeVisible()
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify({
    version: 1, checkIns: [], ...data,
  })), { key: storageKey, data })
  await page.reload()
  await expect(page.getByRole('note')).toBeVisible()
}

function saved(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

async function preview(page, zone) {
  await page.getByRole('button', { name: 'Time-zone settings', exact: true }).click()
  await page.getByLabel('Tracking time zone', { exact: true }).selectOption(zone)
  await page.getByRole('button', { name: 'Preview change', exact: true }).click()
}

async function changeZone(page, zone) {
  await preview(page, zone)
  await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('zone previews need confirmation and saved records, schedules, and pauses never move', async ({ page }) => {
  const reading = {
    ...walk, id: 'read', name: 'Read a book', tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5,
    targetChanges: [{ effectiveDate: '2026-12-26', target: 40, busyDayTarget: 10 }],
    pauses: [{ startDate: '2026-12-28', endDate: '2026-12-29' }],
  }
  await seed(page, { habits: [reading], checkIns: [
    { habitId: 'read', date: '2026-12-25', amount: 20, unit: 'pages', target: 20, busyDayTarget: 5 },
  ] })
  const original = await saved(page)
  await preview(page, 'Pacific/Kiritimati')
  await expect(page.getByRole('region', { name: 'Review time-zone change', exact: true })).toContainText('New today: 2026-12-26')
  expect(await saved(page)).toEqual(original)
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  expect(await saved(page)).toEqual(original)
  await changeZone(page, 'Pacific/Kiritimati')
  let current = await saved(page)
  expect(current.habits).toEqual(original.habits)
  expect(current.checkIns).toEqual(original.checkIns)
  await page.getByRole('button', { name: 'Record progress for Read a book', exact: true }).click()
  await page.getByLabel("Today's total (pages)", { exact: true }).fill('40')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  current = await saved(page)
  expect(current.checkIns.map((entry) => entry.date)).toEqual(['2026-12-25', '2026-12-26'])
  await changeZone(page, 'America/Los_Angeles')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Time-zone settings', exact: true })).toBeEnabled()
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Read a book on 2026-12-26: Future date', exact: true })).toBeDisabled()
  expect((await saved(page)).checkIns).toEqual(current.checkIns)
  await changeZone(page, '')
  expect((await saved(page)).timeZone).toBeUndefined()
  expect((await saved(page)).checkIns).toEqual(current.checkIns)
})

test('a configured zone controls midnight and new pause dates instead of the device zone', async ({ page }) => {
  await seed(page, undefined, '2026-12-25T09:59:30Z')
  await changeZone(page, 'Pacific/Kiritimati')
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  await page.clock.fastForward(60_000)
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  expect((await saved(page)).checkIns.map((entry) => entry.date)).toEqual(['2026-12-25', '2026-12-26'])
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Manage pauses for Walk outside', exact: true }).click()
  await expect(page.getByLabel('Pause from', { exact: true })).toHaveValue('2026-12-27')
})

test('failed zone saves preserve the old setting and invalid saved zones are not overwritten', async ({ page }) => {
  await seed(page)
  const original = await saved(page)
  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    window.failZoneSave = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failZoneSave) throw new DOMException('Storage full', 'QuotaExceededError')
      return write.call(this, key, value)
    }
  })
  await preview(page, 'Pacific/Kiritimati')
  await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Your changes could not be saved')
  expect(await saved(page)).toEqual(original)
  await page.evaluate(() => { window.failZoneSave = false })
  await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const invalid = JSON.stringify({ ...(await saved(page)), timeZone: 'No/Such_Zone' })
  await page.evaluate(({ key, invalid }) => localStorage.setItem(key, invalid), { key: storageKey, invalid })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Saved habits could not be read safely')
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(invalid)
})

test('a stale browser tab cannot overwrite another tab time-zone setting', async ({ page, context }) => {
  await seed(page)
  const other = await context.newPage()
  await other.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
  await other.goto('/')
  await expect(other.getByRole('note')).toBeVisible()
  await changeZone(page, 'Pacific/Kiritimati')
  await preview(other, 'UTC')
  await other.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(other.getByRole('alert')).toContainText('changed in another tab')
  expect((await saved(other)).timeZone).toBe('Pacific/Kiritimati')
  await other.reload()
  await expect(other.locator('.tracking-note').first()).toContainText('Pacific/Kiritimati')
})

test('a preview that crosses midnight must be reviewed again before applying', async ({ page }) => {
  await seed(page, undefined, '2026-12-25T09:59:30Z')
  await preview(page, 'Pacific/Kiritimati')
  await page.clock.fastForward(60_000)
  await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Preview the change again')
  expect((await saved(page)).timeZone).toBeUndefined()
  await page.getByRole('button', { name: 'Preview change', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Review time-zone change', exact: true })).toContainText('New today: 2026-12-26')
  await page.getByRole('button', { name: 'Confirm time-zone change', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a saved zone handles the repeated daylight-saving hour without duplicate dates', async ({ page }) => {
  await seed(page, undefined, '2026-11-01T06:30:00Z')
  await changeZone(page, 'America/Los_Angeles')
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  await page.clock.fastForward(3.5 * 60 * 60 * 1000)
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  expect((await saved(page)).checkIns.map((entry) => entry.date)).toEqual(['2026-10-31', '2026-11-01'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
