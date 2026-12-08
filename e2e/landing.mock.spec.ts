// Landing page and How it works page (HPD-203), signed out, with a stand-in Supabase.
import { expect, test } from '@playwright/test'
import { fakeSupabase } from './fake-supabase'

test.beforeEach(async ({ page }) => { await fakeSupabase(page, {}) })

test('landing: hero, trust line, set up steps, journey, closing band, and no horizontal scroll', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Let's showcase\s*your values to the world\./)
  await expect(page.getByRole('img', { name: /smiling woman/ })).toBeVisible()
  const trust = page.getByRole('list', { name: 'What you get' })
  for (const t of ['Free to start', 'No post without your approval', 'No card needed']) await expect(trust).toContainText(t)
  await expect(page.getByRole('heading', { name: 'Set up in a few steps' })).toBeVisible()
  await expect(page.getByRole('heading', { name: "You don't need to do it all alone." })).toBeVisible()
  await expect(page.locator('.cc')).toHaveCount(6)
  await expect(page.getByRole('heading', { name: 'Your next post starts with one thought.' })).toBeVisible()
  // The old platform line and the duplicate "What Hiba does" section are gone.
  await expect(page.getByText(/What Hiba does|Coming soon/)).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await page.getByRole('link', { name: 'Create your account' }).click()
  await expect(page).toHaveURL(/\/auth$/)
})

test('menu: Get started, How it works, Sign in and Questions; Sign in opens the sign-in form', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open menu' }).click()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  for (const name of ['Get started', 'How it works', 'Sign in', 'Questions']) await expect(menu.getByRole('link', { name })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  await page.getByRole('button', { name: 'Open menu' }).click()
  await menu.getByRole('link', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/auth\?mode=login$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/sign in|welcome back/i)
})

test('questions open in a panel, one card per question, and close again', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Explore the questions/ }).click()
  const panel = page.getByRole('dialog', { name: 'You have a question for Hiba?' })
  await expect(panel).toBeVisible()
  await expect(panel.locator('details')).toHaveCount(10)
  await expect(panel.getByText(/designed to help you communicate in your own voice/)).toBeVisible()
  await panel.getByText('Will Hiba publish anything without my approval?').click()
  await expect(panel.getByText(/Hiba only picks the time for the posts you have approved/)).toBeVisible()
  await panel.getByRole('button', { name: 'Close questions' }).click()
  await expect(panel).toBeHidden()
  await expect(page).toHaveURL(/\/$/)
})

test('How it works: its own page with the phone and the real post, steps jump, Back to home returns', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'See how it works' }).click()
  await expect(page).toHaveURL(/\/how-it-works$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Watch one real idea become a LinkedIn post.')
  await page.getByRole('button', { name: /Approve and publish/ }).click()
  await expect(page.getByRole('button', { name: /Approve and publish/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.view.on')).toContainText('Final check')
  await expect(page.locator('.view.on')).toContainText('Would you be proud to use your product if someone else built it?')
  // The whole phone fits the window.
  const phone = await page.locator('.phone').boundingBox()
  expect(phone!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await page.getByRole('link', { name: 'Back to home' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText("Let's show")
})

test('Questions from the How it works menu opens the panel on the landing page', async ({ page }) => {
  await page.goto('/how-it-works')
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Questions' }).click()
  await expect(page).toHaveURL(/\/#faq$/)
  await expect(page.getByRole('dialog', { name: 'You have a question for Hiba?' })).toBeVisible()
})

test('footer (HPD-208): Product, Legal and Contact links, the Google data line, and Privacy opens', async ({ page }) => {
  await page.goto('/')
  const foot = page.locator('footer')
  for (const name of ['How it works', 'Questions', 'Sign in', 'Get started', 'Terms of Service']) {
    await expect(foot.getByRole('navigation').getByRole('link', { name })).toBeVisible()
  }
  await expect(foot.getByRole('link', { name: /@/ })).toHaveAttribute('href', /^mailto:/)
  await expect(foot).toContainText('Hiba receives only your name and email address from Google')
  await foot.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Privacy Policy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
})

test('the browser tab and home screen icons are the Hiba logo', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.locator('link[rel="icon"][sizes="48x48"]')).toHaveAttribute('href', '/favicon-48.png')
  for (const path of ['/favicon-48.png', '/apple-touch-icon.png', '/site.webmanifest', '/og-image.png']) {
    expect((await request.get(path)).ok()).toBe(true)
  }
})
