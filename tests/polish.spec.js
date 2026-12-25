import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const key = 'daywell.habits.v1'
const base = {
  id: 'walk', name: 'Walk outside', description: 'A little room in the day.', category: 'Movement', period: 'Morning',
  icon: 'move', tone: 'orange', archived: false, tracking: 'checkoff', startDate: '2026-12-18', weekdays: [1, 2, 3, 4, 5, 6, 0],
}

async function seed(page, target = 'today', theme = 'light') {
  await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
  await page.goto('/')
  await expect(page.getByRole('note')).toContainText('Saved on this browser only.')
  await page.evaluate(({ key, base, theme }) => {
    localStorage.setItem(key, JSON.stringify({
      version: 1, timeZone: 'UTC', habits: [
        base,
        { ...base, id: 'pages', name: 'Read a little', category: 'Learning', icon: 'read', tone: 'blue', tracking: 'quantity', unit: 'pages', target: 20, busyDayTarget: 5 },
        { ...base, id: 'weekly', name: 'Flexible practice', weeklyTarget: 3, tone: 'purple' },
      ],
      checkIns: [
        { habitId: 'walk', date: '2026-12-24' }, { habitId: 'walk', date: '2026-12-25' },
        { habitId: 'pages', date: '2026-12-25', amount: 8, unit: 'pages', target: 20, busyDayTarget: 5 },
      ],
    }))
    localStorage.setItem('daywell.theme.v1', theme)
  }, { key, base, theme })
  await page.goto(`/#${target}`)
  await page.reload()
  await expect(page.getByRole('button', { name: 'New habit', exact: true })).toBeEnabled()
}

async function signup(page) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: 'New here? Create an account' }).click()
  await page.getByLabel('Email address').fill(`${randomUUID()}@example.test`)
  await page.getByLabel('Password', { exact: true }).fill('A long account test password!')
  await page.getByLabel('Confirm password', { exact: true }).fill('A long account test password!')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('note')).toContainText('Account storage:')
}

for (const theme of ['light', 'dark']) {
  for (const target of ['today', 'habits', 'week', 'insights', 'reset']) {
    test(`${theme} ${target} meets automated WCAG checks and fits the viewport`, async ({ page }) => {
      await seed(page, target, theme)
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(results.violations).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  }
}

test('theme persistence never changes tracker records and keyboard dialogs respect reduced motion', async ({ page }) => {
  await seed(page)
  const saved = await page.evaluate((key) => localStorage.getItem(key), key)
  await page.getByRole('button', { name: 'Switch to dark theme', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(saved)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const button = page.getByRole('button', { name: 'New habit', exact: true })
  await button.click()
  await expect(page.getByLabel('Habit name', { exact: false })).toBeFocused()
  expect(await page.getByRole('dialog').evaluate((dialog) => getComputedStyle(dialog).animationName)).toBe('none')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button).toBeFocused()
})

test('browser export downloads complete private data without mutating records or mixing in account data', async ({ page }) => {
  await seed(page)
  const saved = await page.evaluate((key) => localStorage.getItem(key), key)
  await page.getByRole('button', { name: 'Data and account', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON export', exact: true }).click()
  const download = await pending
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(exported.storage).toBe('browser')
  expect(exported.habits).toHaveLength(3)
  expect(exported.checkIns[2].target).toBe(20)
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(saved)
  await expect(page.getByRole('heading', { name: 'Delete this account permanently', exact: true })).toHaveCount(0)
})

test('account export and password-confirmed deletion preserve browser records and hide other signed-in tabs', async ({ page, context }) => {
  await seed(page)
  const saved = await page.evaluate((key) => localStorage.getItem(key), key)
  await signup(page)
  await page.getByRole('button', { name: 'New habit', exact: true }).click()
  await page.getByLabel('Habit name', { exact: false }).fill('Account export habit')
  await page.getByRole('button', { name: 'Create habit', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.getByRole('note')).toContainText('Account storage:')
  await page.getByRole('button', { name: 'Data and account', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON export', exact: true }).click()
  const download = await pending
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(exported.storage).toBe('account')
  expect(exported.habits.map((habit) => habit.name)).toEqual(['Account export habit'])
  expect(JSON.stringify(exported)).not.toContain('passwordHash')
  await expect(page.getByRole('button', { name: 'Delete my account permanently', exact: true })).toBeDisabled()
  await page.getByLabel('Current password', { exact: true }).fill('A wrong password to test!')
  await page.getByLabel('Type DELETE to confirm', { exact: true }).fill('DELETE')
  await page.getByRole('button', { name: 'Delete my account permanently', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('password is incorrect')
  await page.getByLabel('Current password', { exact: true }).fill('A long account test password!')
  await page.getByRole('button', { name: 'Delete my account permanently', exact: true }).click()
  await expect(page.getByRole('note')).toContainText('Saved on this browser only.')
  await expect(second.getByRole('heading', { name: 'Your account is safely hidden.', exact: true })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(saved)
  await expect(page.getByRole('heading', { name: 'Walk outside', exact: true })).toBeVisible()
  expect((await page.request.get('/api/auth/me')).status()).toBe(401)
  await second.close()
})

test('an uncertain deletion response hides account data and never automatically repeats the request', async ({ page }) => {
  await seed(page)
  await signup(page)
  await page.getByRole('button', { name: 'Data and account', exact: true }).click()
  let attempts = 0
  await page.route('**/api/auth/account', async (route) => {
    attempts += 1
    await route.fetch()
    await route.abort('failed')
  })
  await page.getByLabel('Current password', { exact: true }).fill('A long account test password!')
  await page.getByLabel('Type DELETE to confirm', { exact: true }).fill('DELETE')
  await page.getByRole('button', { name: 'Delete my account permanently', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your account is safely hidden.', exact: true })).toBeVisible()
  expect(attempts).toBe(1)
})
