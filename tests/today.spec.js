import { test, expect } from '@playwright/test'

test('Today preview renders sample data without page errors or horizontal overflow', async ({ page }) => {
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: 'View sample day' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Small steps. Better days.')
  await expect(page.getByRole('note')).toContainText('sample habits, not your personal records')
  await expect(page.getByRole('list', { name: 'Sample habits' }).getByRole('listitem')).toHaveCount(5)
  await expect(page.getByRole('img', { name: '40% of sample habits fully completed' })).toBeVisible()
  await expect(page.getByRole('button', { name: /New habit/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /Read-only preview/ })).toHaveCount(5)
  for (const button of await page.getByRole('button', { name: /Read-only preview/ }).all()) {
    await expect(button).toBeDisabled()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(pageErrors).toEqual([])
})

test('time-of-day filters change sample cards and announce the result', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View sample day' }).click()
  const habits = page.getByRole('list', { name: 'Sample habits' }).getByRole('listitem')
  await page.getByRole('button', { name: 'Morning', exact: true }).click()
  await expect(habits).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Morning', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toHaveText('3 sample habits shown')

  await page.getByRole('button', { name: 'Evening', exact: true }).click()
  await expect(habits).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'Get lost in a good book' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Start with a glass of water' })).toHaveCount(0)
  for (const period of ['Afternoon', 'Night']) {
    await page.getByRole('button', { name: period, exact: true }).click()
    await expect(habits).toHaveCount(0)
    await expect(page.getByRole('heading', { name: `No ${period.toLowerCase()} habits yet.`, exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'All habits', exact: true }).click()
  await expect(habits).toHaveCount(5)
})

test('navigation marks Today as current and opens Insights and Weekly reset', async ({ page, isMobile }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: isMobile ? 'Mobile navigation' : 'Main navigation', exact: true })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('link', { name: 'My habits' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Insights', exact: true })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Weekly reset', exact: true })).toBeVisible()
})

test('layout stays within narrow and intermediate screen widths', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View sample day' }).click()
  for (const width of [320, 640, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const filters = page.getByRole('group', { name: 'Filter habits by time of day' })
    expect(await filters.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(filters.getByRole('button', { name: 'Night', exact: true })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
})
