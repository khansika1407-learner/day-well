import { test, expect } from '@playwright/test'

const storageKey = 'daywell.habits.v1'

test.use({ timezoneId: 'Asia/Kolkata' })
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-25T06:00:00Z') })
})

async function createQuantity(page, { name = 'Read a book', unit = 'pages', target = '20', busy = '5' } = {}) {
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill(name)
  await page.getByLabel('Tracking type', { exact: true }).selectOption('quantity')
  await page.getByLabel('Unit', { exact: true }).fill(unit)
  await page.getByLabel('Normal target', { exact: true }).fill(target)
  await page.getByLabel('Busy-day target').fill(busy)
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function recordAmount(page, amount, name = 'Read a book', unit = 'pages') {
  await page.getByRole('button', { name: `Record progress for ${name}`, exact: true }).click()
  await page.getByLabel(`Today's total (${unit})`, { exact: true }).fill(amount)
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

function savedTracker(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)
}

function progress(page, percentage) {
  return page.getByRole('img', { name: `${percentage}% of today's habits fully completed`, exact: true })
}

test('quantity totals distinguish partial, busy-day, full, reduced, and cleared progress', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page)
  const card = page.getByRole('list', { name: 'Your habits' }).getByRole('listitem')

  await recordAmount(page, '2')
  await expect(card).toContainText('2 / 20 pages')
  await expect(card).toContainText('Partial progress')
  await expect(progress(page, 0)).toBeVisible()
  await expect(page.getByText('1 habit with partial progress', { exact: true })).toBeVisible()
  await recordAmount(page, '5')
  await expect(card).toContainText('Busy-day target met')
  await expect(progress(page, 0)).toBeVisible()
  await recordAmount(page, '8')
  await expect(card).toContainText('8 / 20 pages')
  await expect(card).toContainText('Busy-day target met')
  await expect(card).not.toContainText('Full target met')
  await expect(page.getByText('1 busy-day target met', { exact: true })).toBeVisible()
  await expect(progress(page, 0)).toBeVisible()
  await page.reload()
  await expect(card).toContainText('8 / 20 pages')
  await expect(card).toContainText('Busy-day target met')
  await expect(progress(page, 0)).toBeVisible()

  await recordAmount(page, '20')
  await expect(card).toContainText('Full target met')
  await expect(progress(page, 100)).toBeVisible()
  await expect(page.getByText('1 busy-day target met', { exact: true })).toHaveCount(0)
  await recordAmount(page, '25')
  await expect(card).toContainText('25 / 20 pages')
  await expect(progress(page, 100)).toBeVisible()
  await recordAmount(page, '3')
  await expect(card).toContainText('3 / 20 pages')
  await expect(card).toContainText('Partial progress')
  await expect(progress(page, 0)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toHaveLength(1)
  await recordAmount(page, '0')
  await page.reload()
  await expect(card).toContainText('0 / 20 pages')
  await expect(card).toContainText('Not started')
  expect((await savedTracker(page)).checkIns).toEqual([])
})

test('quantity targets and totals are validated without saving invalid values', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Read a book')
  await page.getByLabel('Tracking type', { exact: true }).selectOption('quantity')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Enter a unit')
  await page.getByLabel('Unit', { exact: true }).fill('pages')
  for (const [target, busy, error] of [
    ['', '', 'normal target'],
    ['0', '', 'normal target'],
    ['-1', '', 'normal target'],
    ['20', '0', 'busy-day target'],
    ['20', '20', 'busy-day target'],
    ['20', '21', 'busy-day target'],
  ]) {
    await page.getByLabel('Normal target', { exact: true }).fill(target)
    await page.getByLabel('Busy-day target').fill(busy)
    await page.getByRole('button', { name: 'Create habit', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(error)
    expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull()
  }
  await page.getByLabel('Busy-day target').fill('5')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await page.getByRole('button', { name: 'Record progress for Read a book', exact: true }).click()
  for (const amount of ['', '-2']) {
    await page.getByLabel("Today's total (pages)", { exact: true }).fill(amount)
    await page.getByRole('button', { name: 'Save progress', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('zero or more')
    expect((await savedTracker(page)).checkIns).toEqual([])
  }
})

test('decimal quantities work without a busy-day target', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page, { name: 'Walk outside', unit: 'km', target: '1.5', busy: '' })
  await recordAmount(page, '0.75', 'Walk outside', 'km')
  const card = page.getByRole('list', { name: 'Your habits' }).getByRole('listitem')
  await expect(card).toContainText('0.75 / 1.5 km')
  await expect(card).toContainText('Partial progress')
  await expect(card).not.toContainText('Busy-day target met')
  await recordAmount(page, '1.5', 'Walk outside', 'km')
  await expect(card).toContainText('Full target met')
  await expect(progress(page, 100)).toBeVisible()
  await page.reload()
  expect((await savedTracker(page)).checkIns[0].amount).toBe(1.5)
})

test('target changes start tomorrow, replace pending edits, and preserve recorded targets', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page)
  await recordAmount(page, '2')
  await page.getByRole('button', { name: 'Edit habit: Read a book', exact: true }).click()
  await expect(page.getByLabel('Tracking type', { exact: true })).toBeDisabled()
  await expect(page.getByLabel('Unit', { exact: true })).toHaveJSProperty('readOnly', true)
  await page.getByLabel('Normal target', { exact: true }).fill('30')
  await page.getByLabel('Busy-day target').fill('10')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  const card = page.getByRole('list', { name: 'Your habits' }).getByRole('listitem')
  await expect(card).toContainText('2 / 20 pages')
  await page.reload()
  await page.getByRole('button', { name: 'Edit habit: Read a book', exact: true }).click()
  await expect(page.getByLabel('Normal target', { exact: true })).toHaveValue('30')
  await page.getByLabel('Normal target', { exact: true }).fill('40')
  await page.getByLabel('Busy-day target').fill('15')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await page.getByRole('button', { name: 'Edit habit: Read a book', exact: true }).click()
  await expect(page.getByLabel('Normal target', { exact: true })).toHaveValue('40')
  await expect(page.getByLabel('Busy-day target')).toHaveValue('15')
  await page.getByLabel('Description').fill('A small reading break each day.')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  expect((await savedTracker(page)).habits[0].targetChanges).toEqual([
    { effectiveDate: '2026-12-26', target: 40, busyDayTarget: 15 },
  ])
  await recordAmount(page, '8')
  await expect(card).toContainText('8 / 20 pages')
  await expect(card).toContainText('Busy-day target met')
  await page.clock.fastForward(24 * 60 * 60 * 1000)
  await expect(card).toContainText('0 / 40 pages')
  await recordAmount(page, '15')
  await expect(card).toContainText('15 / 40 pages')
  await expect(card).toContainText('Busy-day target met')
  await expect(progress(page, 0)).toBeVisible()
  const saved = await savedTracker(page)
  expect(saved.checkIns.map(({ date, amount, target, busyDayTarget }) => ({ date, amount, target, busyDayTarget }))).toEqual([
    { date: '2026-12-25', amount: 8, target: 20, busyDayTarget: 5 },
    { date: '2026-12-26', amount: 15, target: 40, busyDayTarget: 15 },
  ])
})

test('unrecorded check-off habits can become quantity habits without fabricating progress', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name').fill('Read a book')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await page.getByRole('button', { name: 'Edit habit: Read a book', exact: true }).click()
  await expect(page.getByLabel('Tracking type', { exact: true })).toBeEnabled()
  await page.getByLabel('Tracking type', { exact: true }).selectOption('quantity')
  await page.getByLabel('Unit', { exact: true }).fill('pages')
  await page.getByLabel('Normal target', { exact: true }).fill('20')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Record progress for Read a book', exact: true })).toBeVisible()
  expect((await savedTracker(page)).checkIns).toEqual([])
  await expect(progress(page, 0)).toBeVisible()
})

test('cancelled and failed quantity updates leave the last saved amount intact', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page)
  await recordAmount(page, '8')
  await page.getByRole('button', { name: 'Record progress for Read a book', exact: true }).click()
  await page.getByLabel("Today's total (pages)", { exact: true }).fill('20')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect((await savedTracker(page)).checkIns[0].amount).toBe(8)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    window.failQuantitySave = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'daywell.habits.v1' && window.failQuantitySave) {
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      return original.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Record progress for Read a book', exact: true }).click()
  await page.getByLabel("Today's total (pages)", { exact: true }).fill('20')
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Your changes could not be saved')
  expect((await savedTracker(page)).checkIns[0].amount).toBe(8)
  await page.evaluate(() => { window.failQuantitySave = false })
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(progress(page, 100)).toBeVisible()
  expect((await savedTracker(page)).checkIns).toHaveLength(1)
})

test('a progress form opened yesterday cannot save into either day after midnight', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page)
  await recordAmount(page, '8')
  await page.getByRole('button', { name: 'Record progress for Read a book', exact: true }).click()
  await page.getByLabel("Today's total (pages)", { exact: true }).fill('20')
  await page.clock.setSystemTime(new Date('2026-12-26T06:00:00Z'))
  await page.getByRole('button', { name: 'Save progress', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('A new day has started')
  const saved = await savedTracker(page)
  expect(saved.checkIns).toHaveLength(1)
  expect(saved.checkIns[0].date).toBe('2026-12-25')
  expect(saved.checkIns[0].amount).toBe(8)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Your habits' })).toContainText('0 / 20 pages')
})

test('invalid saved quantity records are not loaded or silently overwritten', async ({ page }) => {
  await page.goto('/')
  await createQuantity(page)
  await recordAmount(page, '8')
  const saved = await savedTracker(page)
  for (const invalid of [{ amount: -1 }, { target: 0 }, { unit: 'minutes' }]) {
    const data = { ...saved, checkIns: [{ ...saved.checkIns[0], ...invalid }] }
    await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: storageKey, data })
    await page.reload()
    await expect(page.getByRole('alert')).toContainText('Nothing has been overwritten')
    await expect(page.getByRole('button', { name: 'New habit', exact: true })).toBeDisabled()
    expect(await savedTracker(page)).toEqual(data)
  }
})

test('quantity controls fit narrow screens with long names and units', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  const name = 'A'.repeat(80)
  await createQuantity(page, { name, unit: 'minutes of practice' })
  await recordAmount(page, '8', name, 'minutes of practice')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: `Record progress for ${name}`, exact: true }).click()
  expect(await page.getByRole('dialog').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
})
