import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'
const reading = {
  id: 'reading',
  name: 'Read before bed',
  description: '',
  category: 'Learning',
  period: 'Night',
  icon: 'read',
  tone: 'blue',
  archived: false,
}
const walking = { ...reading, id: 'walking', name: 'Go for a walk', period: 'Morning', icon: 'move' }

test.use({ timezoneId: 'Asia/Kolkata' })

async function seedTracker(page, data, time = '2026-12-25T06:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/')
  await expect(page.getByRole('note')).toBeVisible()
  await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: storageKey,
    value: { version: 1, ...data },
  })
  await page.reload()
  await expect(page.getByRole('note')).toBeVisible()
}

function savedTracker(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

function progress(page, percentage) {
  return page.getByRole('img', { name: `${percentage}% of today's habits fully completed`, exact: true })
}

test('legacy habits support keyboard check-ins, undo, persistence, and one record per day', async ({ page }) => {
  await seedTracker(page, { habits: [reading, walking] })
  await expect(progress(page, 0)).toBeVisible()
  const mark = page.getByRole('button', { name: 'Mark Read before bed complete', exact: true })
  await mark.focus()
  await page.keyboard.press('Space')
  const undo = page.getByRole('button', { name: 'Undo completion for Read before bed', exact: true })
  await expect(undo).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page, 50)).toBeVisible()
  let saved = await savedTracker(page)
  expect(saved.checkIns).toEqual([{ habitId: 'reading', date: '2026-12-25' }])
  expect(saved.habits[0]).not.toHaveProperty('completed')
  expect(saved.habits[0]).not.toHaveProperty('checkIns')

  await page.reload()
  await expect(undo).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page, 50)).toBeVisible()
  await undo.click()
  await expect(progress(page, 0)).toBeVisible()
  await mark.click()
  await expect(progress(page, 50)).toBeVisible()
  saved = await savedTracker(page)
  expect(saved.checkIns).toHaveLength(1)
  await undo.click()
  await page.reload()
  await expect(mark).toHaveAttribute('aria-pressed', 'false')
  expect((await savedTracker(page)).checkIns).toEqual([])
})

test('filters and sample previews never change the real daily total or saved records', async ({ page }) => {
  await seedTracker(page, { habits: [reading, walking] })
  await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
  await page.getByRole('button', { name: 'Morning', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Your habits' }).getByRole('listitem')).toHaveCount(1)
  await expect(progress(page, 50)).toBeVisible()
  await page.getByRole('button', { name: 'View sample day' }).click()
  await expect(page.getByRole('img', { name: '40% of sample habits fully completed' })).toBeVisible()
  for (const button of await page.getByRole('button', { name: /Read-only preview/ }).all()) {
    await expect(button).toBeDisabled()
  }
  await page.getByRole('button', { name: 'Back to my habits' }).click()
  await expect(progress(page, 50)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'reading', date: '2026-12-25' }])
})

test('editing and archiving preserve history; deletion removes the habit and its check-ins together', async ({ page }) => {
  await seedTracker(page, {
    habits: [reading, walking],
    checkIns: [
      { habitId: 'reading', date: '2026-12-24' },
      { habitId: 'reading', date: '2026-12-25' },
      { habitId: 'walking', date: '2026-12-24' },
    ],
  })
  await page.getByRole('button', { name: 'Edit habit: Read before bed', exact: true }).click()
  await page.getByLabel('Habit name').fill('Read a chapter')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Undo completion for Read a chapter', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Archive habit: Read a chapter', exact: true }).click()
  expect((await savedTracker(page)).checkIns).toHaveLength(3)
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(progress(page, 0)).toBeVisible()
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Archived', exact: true }).click()
  await page.getByRole('button', { name: 'Restore habit: Read a chapter', exact: true }).click()
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(progress(page, 50)).toBeVisible()
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Active', exact: true }).click()
  await page.getByRole('button', { name: 'Delete habit: Read a chapter', exact: true }).click()
  await page.getByRole('button', { name: 'Delete permanently', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  const saved = await savedTracker(page)
  expect(saved.habits.map((habit) => habit.id)).toEqual(['walking'])
  expect(saved.checkIns).toEqual([{ habitId: 'walking', date: '2026-12-24' }])
})

test('a failed undo keeps the completion and stored record unchanged until a successful retry', async ({ page }) => {
  await seedTracker(page, {
    habits: [reading],
    checkIns: [{ habitId: 'reading', date: '2026-12-25' }],
  })
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    window.failCheckIn = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failCheckIn) {
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      return original.call(this, key, value)
    }
  })
  const undo = page.getByRole('button', { name: 'Undo completion for Read before bed', exact: true })
  await undo.click()
  await expect(page.getByRole('alert')).toContainText('Your changes could not be saved')
  await expect(undo).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page, 100)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toHaveLength(1)
  await page.evaluate(() => { window.failCheckIn = false })
  await undo.click()
  await expect(progress(page, 0)).toBeVisible()
  await page.reload()
  expect((await savedTracker(page)).checkIns).toEqual([])
})

test('a stale tab cannot replace check-ins that another tab already saved', async ({ page, context }) => {
  await seedTracker(page, { habits: [reading, walking] })
  const secondTab = await context.newPage()
  await secondTab.clock.install({ time: new Date('2026-12-25T06:00:00Z') })
  await secondTab.goto('/')
  await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
  await expect(progress(page, 50)).toBeVisible()
  await secondTab.getByRole('button', { name: 'Mark Go for a walk complete', exact: true }).click()
  await expect(secondTab.getByRole('alert')).toContainText('changed in another tab')
  expect((await savedTracker(secondTab)).checkIns).toEqual([{ habitId: 'reading', date: '2026-12-25' }])
  await secondTab.reload()
  await secondTab.getByRole('button', { name: 'Mark Go for a walk complete', exact: true }).click()
  await expect(progress(secondTab, 100)).toBeVisible()
  expect((await savedTracker(secondTab)).checkIns).toHaveLength(2)
  await secondTab.close()
})

test('local midnight starts a new day without erasing the previous day or using the UTC date', async ({ page }) => {
  await seedTracker(page, { habits: [reading] }, '2026-12-25T18:29:30Z')
  await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
  await expect(progress(page, 100)).toBeVisible()
  await page.clock.fastForward(31_000)
  await expect(progress(page, 0)).toBeVisible()
  await expect(page.locator('.date-label')).toContainText('December 26')
  await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
  await expect(progress(page, 100)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toEqual([
    { habitId: 'reading', date: '2026-12-25' },
    { habitId: 'reading', date: '2026-12-26' },
  ])
})

test('returning to a sleeping tab refreshes the day before showing old completions', async ({ page }) => {
  await seedTracker(page, {
    habits: [reading],
    checkIns: [{ habitId: 'reading', date: '2026-12-25' }],
  })
  await expect(progress(page, 100)).toBeVisible()
  await page.clock.setSystemTime(new Date('2026-12-26T06:00:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(progress(page, 0)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark Read before bed complete', exact: true })).toBeVisible()
  expect((await savedTracker(page)).checkIns).toHaveLength(1)
})

test('a stale check-off cannot accidentally undo yesterday after the day changes', async ({ page }) => {
  await seedTracker(page, {
    habits: [reading],
    checkIns: [{ habitId: 'reading', date: '2026-12-25' }],
  }, '2026-12-25T18:29:30Z')
  const undo = page.getByRole('button', { name: 'Undo completion for Read before bed', exact: true })
  await page.clock.setSystemTime(new Date('2026-12-25T18:30:01Z'))
  await undo.evaluate((button) => button.click())
  await expect(page.getByText('A new day has started. Please check in again for today.', { exact: true })).toBeVisible()
  await expect(progress(page, 0)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'reading', date: '2026-12-25' }])
})

for (const [label, entries] of [
  ['duplicate check-ins', [{ habitId: 'reading', date: '2026-12-25' }, { habitId: 'reading', date: '2026-12-25' }]],
  ['an invalid calendar date', [{ habitId: 'reading', date: '2026-02-30' }]],
]) {
  test(`saved data with ${label} is rejected without overwriting it`, async ({ page }) => {
    await seedTracker(page, { habits: [reading], checkIns: entries })
    await expect(page.getByRole('alert')).toContainText('Nothing has been overwritten')
    await expect(page.getByRole('button', { name: 'New habit', exact: true })).toBeDisabled()
    expect((await savedTracker(page)).checkIns).toEqual(entries)
  })
}

test.describe('west of UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })

  test('an evening check-in uses the local date rather than the next UTC day', async ({ page }) => {
    await seedTracker(page, { habits: [reading] }, '2026-12-26T04:30:00Z')
    await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
    await expect(progress(page, 100)).toBeVisible()
    expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'reading', date: '2026-12-25' }])
  })
})

test.describe('daylight saving time', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('a 25-hour local day does not reset after only 24 hours', async ({ page }) => {
    await seedTracker(page, { habits: [reading] }, '2026-11-01T04:30:00Z')
    await page.getByRole('button', { name: 'Mark Read before bed complete', exact: true }).click()
    await expect(progress(page, 100)).toBeVisible()
    await page.clock.fastForward(24 * 60 * 60 * 1000)
    await expect(progress(page, 100)).toBeVisible()
    await expect(page.locator('.date-label')).toContainText('November 1')
    await page.clock.fastForward(31 * 60 * 1000)
    await expect(progress(page, 0)).toBeVisible()
    await expect(page.locator('.date-label')).toContainText('November 2')
    expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'reading', date: '2026-11-01' }])
  })
})
