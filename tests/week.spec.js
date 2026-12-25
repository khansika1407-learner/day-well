import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'
const checkoff = {
  id: 'walk', name: 'Walk outside', description: '', category: 'Movement',
  period: 'Morning', icon: 'move', tone: 'orange', archived: false,
  startDate: '2026-12-21', weekdays: [1, 2, 3, 4, 5, 6, 0],
}
const reading = {
  ...checkoff, id: 'read', name: 'Read a book', category: 'Learning', icon: 'read',
  tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5,
}

test.use({ timezoneId: 'Asia/Kolkata' })

async function seedTracker(page, data, time = '2026-12-25T06:00:00Z') {
  await page.clock.install({ time: new Date(time) })
  await page.goto('/')
  await expect(page.getByRole('note')).toBeVisible()
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify({ version: 1, checkIns: [], ...data })), { key: storageKey, data })
  await page.reload()
  await expect(page.getByRole('note')).toBeVisible()
}

function savedTracker(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

async function openWeek(page) {
  await page.getByRole('link', { name: 'Week', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your week. Your rhythm.')
}

function day(page, name, date) {
  return page.getByRole('button', { name: new RegExp(`^${name} on ${date}:`) })
}

function stat(page, name) {
  return page.getByRole('region', { name: 'Weekly summary', exact: true })
    .getByText(name, { exact: true }).locator('..').locator('dd')
}

async function selectDays(page, names) {
  const group = page.getByRole('group', { name: 'Repeat on', exact: true })
  for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    await group.getByRole('checkbox', { name, exact: true }).setChecked(names.includes(name))
  }
}

test('weekday habits filter Today and its ring, persist, and roll over to an unscheduled day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-25T06:00:00Z') })
  await page.goto('/')
  for (const [name, days] of [['Walk outside', ['Monday', 'Wednesday', 'Friday']], ['Monday reading', ['Monday']]]) {
    await page.getByRole('button', { name: 'New habit', exact: true }).click()
    await page.getByLabel('Habit name').fill(name)
    await selectDays(page, days)
    await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  }
  await expect(page.getByRole('list', { name: 'Your habits' }).getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('list', { name: 'Your habits' })).toContainText('Mon, Wed, Fri')
  await page.getByRole('button', { name: 'Mark Walk outside complete', exact: true }).click()
  await expect(page.getByRole('img', { name: "100% of today's habits fully completed", exact: true })).toBeVisible()
  await page.reload()
  expect((await savedTracker(page)).habits[0].weekdays).toEqual([1, 3, 5])
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Monday reading', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await expect(page.getByRole('heading', { name: 'Nothing scheduled for today.', exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: "0% of today's habits fully completed", exact: true })).toBeVisible()
  await openWeek(page)
  await expect(day(page, 'Walk outside', '2026-12-25')).toContainText('Done')
  await expect(day(page, 'Walk outside', '2026-12-26')).toBeDisabled()
  await expect(day(page, 'Walk outside', '2026-12-21')).toHaveAttribute('aria-label', /Before start date/)
})

test('an empty weekday selection cannot be saved', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Walk outside')
  await selectDays(page, [])
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Choose at least one weekday.')
  expect(await savedTracker(page)).toBeNull()
})

test('weekly totals match scheduled dates and keep busy-day and partial results distinct', async ({ page }) => {
  await seedTracker(page, {
    habits: [reading, { ...checkoff, weekdays: [1, 3, 5] }],
    checkIns: [
      { habitId: 'read', date: '2026-12-21', amount: 20, target: 20, busyDayTarget: 5, unit: 'pages' },
      { habitId: 'read', date: '2026-12-22', amount: 8, target: 20, busyDayTarget: 5, unit: 'pages' },
      { habitId: 'read', date: '2026-12-23', amount: 2, target: 20, busyDayTarget: 5, unit: 'pages' },
      { habitId: 'read', date: '2026-12-25', amount: 25, target: 20, busyDayTarget: 5, unit: 'pages' },
      { habitId: 'walk', date: '2026-12-21' },
    ],
  })
  await openWeek(page)
  await expect(stat(page, 'Full completions')).toHaveText('3 / 8')
  await expect(stat(page, 'Busy-day wins')).toHaveText('1')
  await expect(stat(page, 'Partial progress')).toHaveText('1')
  await expect(stat(page, 'Not recorded')).toHaveText('3')
  await expect(day(page, 'Walk outside', '2026-12-22')).toBeDisabled()
  await expect(day(page, 'Read a book', '2026-12-26')).toHaveAttribute('aria-label', /Future date/)
  await expect(day(page, 'Read a book', '2026-12-26')).toBeDisabled()
  await expect(day(page, 'Read a book', '2026-12-22')).toHaveAttribute('aria-label', /Busy-day target met/)
  await day(page, 'Read a book', '2026-12-24').click()
  await page.getByLabel('Total for this date (pages)', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(stat(page, 'Busy-day wins')).toHaveText('2')
  await expect(stat(page, 'Full completions')).toHaveText('3 / 8')
  expect((await savedTracker(page)).checkIns.find((entry) => entry.date === '2026-12-24').amount).toBe(10)
  await page.reload()
  await expect(day(page, 'Read a book', '2026-12-24')).toContainText('10 pages')
})

test('past check-offs can be added, cancelled, and undone without changing today', async ({ page }) => {
  await seedTracker(page, { habits: [checkoff] })
  await openWeek(page)
  const cell = day(page, 'Walk outside', '2026-12-23')
  await cell.click()
  await page.getByLabel('Completed on this date', { exact: true }).check()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect((await savedTracker(page)).checkIns).toEqual([])
  await cell.click()
  await page.getByLabel('Completed on this date', { exact: true }).check()
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(cell).toContainText('Done')
  await expect(cell).toBeFocused()
  expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'walk', date: '2026-12-23' }])
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('img', { name: "0% of today's habits fully completed", exact: true })).toBeVisible()
  await openWeek(page)
  await cell.click()
  await page.getByLabel('Completed on this date', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await page.reload()
  await expect(cell).toContainText('No record')
  expect((await savedTracker(page)).checkIns).toEqual([])
})

test('schedule edits start tomorrow, replace pending edits, and preserve past opportunities', async ({ page }) => {
  await seedTracker(page, { habits: [checkoff] })
  for (const names of [['Monday'], ['Wednesday']]) {
    await page.getByRole('button', { name: 'Edit habit: Walk outside', exact: true }).click()
    await selectDays(page, names)
    await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  }
  await expect(page.getByRole('button', { name: 'Mark Walk outside complete', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit habit: Walk outside', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Wednesday', exact: true })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Monday', exact: true })).not.toBeChecked()
  await page.getByLabel('Description').fill('Still keeping the pending schedule.')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  expect((await savedTracker(page)).habits[0].scheduleChanges).toEqual([
    { effectiveDate: '2026-12-26', weekdays: [3] },
  ])
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await expect(page.getByRole('heading', { name: 'Nothing scheduled for today.', exact: true })).toBeVisible()
  await openWeek(page)
  await expect(day(page, 'Walk outside', '2026-12-22')).toBeEnabled()
  await expect(day(page, 'Walk outside', '2026-12-25')).toBeEnabled()
  await expect(day(page, 'Walk outside', '2026-12-26')).toBeDisabled()
  await expect(stat(page, 'Full completions')).toHaveText('0 / 5')
})

test('past quantities use historical targets even when cleared and recorded again', async ({ page }) => {
  await seedTracker(page, {
    habits: [{ ...reading, targetChanges: [{ effectiveDate: '2026-12-25', target: 40, busyDayTarget: 10 }] }],
    checkIns: [{ habitId: 'read', date: '2026-12-24', amount: 8, unit: 'pages', target: 20, busyDayTarget: 5 }],
  })
  await openWeek(page)
  const yesterday = day(page, 'Read a book', '2026-12-24')
  await expect(yesterday).toHaveAttribute('aria-label', /Busy-day target met/)
  for (const total of ['0', '20']) {
    await yesterday.click()
    await expect(page.getByRole('dialog')).toContainText('Normal target: 20 pages')
    await page.getByLabel('Total for this date (pages)', { exact: true }).fill(total)
    await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  }
  await expect(yesterday).toHaveAttribute('aria-label', /Full completion/)
  await day(page, 'Read a book', '2026-12-25').click()
  await expect(page.getByRole('dialog')).toContainText('Normal target: 40 pages')
  await page.getByLabel('Total for this date (pages)', { exact: true }).fill('20')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(stat(page, 'Full completions')).toHaveText('1 / 5')
  await expect(stat(page, 'Busy-day wins')).toHaveText('1')
  const saved = await savedTracker(page)
  expect(saved.checkIns).toHaveLength(2)
  expect(saved.checkIns.map(({ date, target }) => ({ date, target }))).toEqual([
    { date: '2026-12-24', target: 20 }, { date: '2026-12-25', target: 40 },
  ])
})

test('week navigation crosses the year boundary and supports direct links', async ({ page }) => {
  await seedTracker(page, {
    habits: [{ ...checkoff, startDate: '2026-12-14' }],
    checkIns: [{ habitId: 'walk', date: '2026-12-20' }],
  }, '2027-01-01T06:00:00Z')
  await page.goto('/#week')
  await expect(page).toHaveTitle('Week · Daywell')
  await expect(page.locator('#week-heading')).toHaveText('Dec 28, 2026 - Jan 3, 2027')
  await expect(page.getByRole('button', { name: 'Next week', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(page.locator('#week-heading')).toHaveText('Dec 21, 2026 - Dec 27, 2026')
  await page.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(day(page, 'Walk outside', '2026-12-20')).toContainText('Done')
  await expect(stat(page, 'Full completions')).toHaveText('1 / 7')
  await expect(page.getByRole('button', { name: 'Previous week', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Next week', exact: true }).click()
  await expect(page.locator('#week-heading')).toHaveText('Dec 21, 2026 - Dec 27, 2026')
  await page.getByRole('button', { name: 'This week', exact: true }).click()
  await expect(page.locator('#week-heading')).toHaveText('Dec 28, 2026 - Jan 3, 2027')
})

test('archiving stops expectations without losing earlier history and restore does not fill the gap', async ({ page }) => {
  await seedTracker(page, { habits: [checkoff], checkIns: [
    { habitId: 'walk', date: '2026-12-21' }, { habitId: 'walk', date: '2026-12-22' },
  ] })
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Archive habit: Walk outside', exact: true }).click()
  await openWeek(page)
  await expect(stat(page, 'Full completions')).toHaveText('2 / 4')
  await expect(day(page, 'Walk outside', '2026-12-25')).toBeDisabled()
  await expect(day(page, 'Walk outside', '2026-12-21')).toContainText('Done')
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.getByRole('link', { name: 'My habits', exact: true }).click()
  await page.getByRole('button', { name: 'Archived', exact: true }).click()
  await page.getByRole('button', { name: 'Restore habit: Walk outside', exact: true }).click()
  await openWeek(page)
  await expect(day(page, 'Walk outside', '2026-12-25')).toBeDisabled()
  await expect(day(page, 'Walk outside', '2026-12-26')).toBeEnabled()
  await expect(stat(page, 'Full completions')).toHaveText('2 / 5')
  await day(page, 'Walk outside', '2026-12-22').click()
  await page.getByLabel('Completed on this date', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(stat(page, 'Full completions')).toHaveText('1 / 5')
  await page.reload()
  await expect(stat(page, 'Full completions')).toHaveText('1 / 5')
})

test('legacy schedules migrate once, retaining records and a persistent tracking start', async ({ page }) => {
  const legacy = { ...checkoff }
  delete legacy.startDate
  delete legacy.weekdays
  await seedTracker(page, {
    habits: [legacy, { ...legacy, id: 'new', name: 'No previous history' }],
    checkIns: [{ habitId: 'walk', date: '2026-12-23' }],
  })
  let saved = await savedTracker(page)
  expect(saved.habits.map((habit) => habit.startDate)).toEqual(['2026-12-23', '2026-12-25'])
  expect(saved.habits[0].weekdays).toEqual([1, 2, 3, 4, 5, 6, 0])
  expect(saved.checkIns).toEqual([{ habitId: 'walk', date: '2026-12-23' }])
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await page.reload()
  saved = await savedTracker(page)
  expect(saved.habits.map((habit) => habit.startDate)).toEqual(['2026-12-23', '2026-12-25'])
  await openWeek(page)
  await expect(stat(page, 'Full completions')).toHaveText('1 / 6')
})

test('failed weekly saves and a date that becomes future cannot overwrite saved check-ins', async ({ page }) => {
  await seedTracker(page, { habits: [checkoff] })
  await openWeek(page)
  await day(page, 'Walk outside', '2026-12-23').click()
  await page.getByLabel('Completed on this date', { exact: true }).check()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    window.failWeeklySave = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failWeeklySave) throw new DOMException('Storage full', 'QuotaExceededError')
      return original.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Your changes could not be saved')
  expect((await savedTracker(page)).checkIns).toEqual([])
  await page.evaluate(() => { window.failWeeklySave = false })
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(day(page, 'Walk outside', '2026-12-23')).toContainText('Done')
  await day(page, 'Walk outside', '2026-12-25').click()
  await page.getByLabel('Completed on this date', { exact: true }).check()
  await page.clock.setSystemTime(new Date('2026-12-24T06:00:00Z'))
  await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Future check-ins are not allowed')
  expect((await savedTracker(page)).checkIns).toEqual([{ habitId: 'walk', date: '2026-12-23' }])
})

test('a failed schedule migration leaves the original saved data intact', async ({ page }) => {
  const legacy = { ...checkoff }
  delete legacy.startDate
  delete legacy.weekdays
  const original = { version: 1, habits: [legacy], checkIns: [{ habitId: 'walk', date: '2026-12-23' }] }
  await page.goto('/')
  await expect(page.getByRole('note')).toBeVisible()
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: storageKey, data: original })
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1') throw new DOMException('Storage full', 'QuotaExceededError')
      return setItem.call(this, key, value)
    }
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Your saved habits need a schedule update')
  await expect(page.getByRole('button', { name: 'New habit', exact: true })).toBeDisabled()
  expect(await savedTracker(page)).toEqual(original)
})

test('invalid saved weekday rules are rejected without overwriting data', async ({ page }) => {
  for (const invalid of [{ weekdays: [] }, { scheduleChanges: [{ effectiveDate: '2026-02-30', weekdays: [1] }] }]) {
    const data = { version: 1, habits: [{ ...checkoff, ...invalid }], checkIns: [] }
    await page.goto('/')
    await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: storageKey, data })
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('Nothing has been overwritten')
    expect(await savedTracker(page)).toEqual(data)
  }
})

test('the weekly grid scrolls internally on narrow screens and long-name forms stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const name = 'A'.repeat(80)
  await seedTracker(page, { habits: [{ ...reading, name, unit: 'minutes of practice' }] })
  await openWeek(page)
  const grid = page.getByRole('region', { name: 'Weekly habit grid', exact: true })
  expect(await grid.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await day(page, name, '2026-12-25').click()
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await page.getByLabel('Total for this date (minutes of practice)', { exact: true }).fill('8')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  expect((await savedTracker(page)).checkIns[0].amount).toBe(8)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('daylight saving week', () => {
  test.use({ timezoneId: 'America/New_York' })
  test('Sunday belongs to the same calendar week across a 25-hour day', async ({ page }) => {
    await seedTracker(page, { habits: [{ ...checkoff, startDate: '2026-10-26' }] }, '2026-11-01T04:30:00Z')
    await openWeek(page)
    await expect(page.locator('#week-heading')).toHaveText('Oct 26, 2026 - Nov 1, 2026')
    await day(page, 'Walk outside', '2026-11-01').click()
    await page.getByLabel('Completed on this date', { exact: true }).check()
    await page.getByRole('button', { name: 'Save check-in', exact: true }).click()
    await page.clock.fastForward(24 * 60 * 60 * 1000)
    await expect(page.locator('#week-heading')).toHaveText('Oct 26, 2026 - Nov 1, 2026')
    await expect(stat(page, 'Full completions')).toHaveText('1 / 7')
    await page.clock.fastForward(31 * 60 * 1000)
    await expect(page.locator('#week-heading')).toHaveText('Nov 2, 2026 - Nov 8, 2026')
    await expect(stat(page, 'Full completions')).toHaveText('0 / 1')
  })
})
