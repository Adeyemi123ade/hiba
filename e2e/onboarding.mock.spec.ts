// Onboarding wrap-up (owner, 12 Dec 2026, HPD-213): every screen is a card with the Hiba logo inside,
// no step count, no name question, one screen for posts per week, approval, days, time and switches,
// and arrows instead of "Edit" on the review screen.
import { expect, test } from '@playwright/test'
import { fakeSupabase, signInBefore } from './fake-supabase'
import type { Row, Tables } from './fake-db'
import { completeOnboarding } from './steps'

const ME = { id: '77777777-7777-4777-8777-777777777777', email: 'onboard@example.com' }

async function start(page: import('@playwright/test').Page) {
  const db = { profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: 'Jo', onboarding: {}, onboarding_completed: false,
    terms_accepted_at: new Date().toISOString(), draft_platforms: ['linkedin'] }] } as unknown as Tables
  await signInBefore(page, ME)
  await fakeSupabase(page, { db, rpc: { is_admin: () => false, my_account_paused: () => false, my_allowances: () => [], search_posts: () => [] } })
  return db
}

test('sign up and sign in sit on a card with the logo inside', async ({ page }) => {
  await fakeSupabase(page, {})
  await page.goto('/auth')
  const card = page.locator('div', { has: page.getByRole('heading', { name: 'Create your account' }) }).last()
  await expect(card.getByRole('img', { name: /hiba/i })).toBeVisible()
  // The whole form fits without scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)
})

test('no name question and no step count; the logo is inside each card; no Sign out on the questions', async ({ page }) => {
  await start(page)
  await page.goto('/onboarding')
  await page.getByRole('button', { name: /build your profile/i }).click()
  const form = page.locator('form')
  await expect(form.getByRole('heading', { level: 1 })).toHaveText('What do you do?')
  await expect(form.getByText('What profession fits you best?')).toBeVisible()
  await expect(form.getByPlaceholder('Or type your own, e.g. Product Manager')).toBeVisible()
  await expect(form.getByRole('img', { name: /hiba/i })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Onboarding progress' })).toBeVisible()
  await expect(page.getByText(/Step \d+ of/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0)
  await expect(page.getByText('What should I call you?')).toHaveCount(0)
})

test('one screen asks posts per week, approval, days, time and the switches, and keeps each answer', async ({ page }) => {
  const db = await start(page)
  await page.goto('/onboarding')
  await completeOnboarding(page)
  const saved = (db.profiles[0] as Row).onboarding as Row
  expect(saved.frequency).toBe('1')
  expect(saved.approval).toBe('i-will-review-every-post')
  expect(Array.isArray(saved.workingPrefs)).toBe(true)
  // Onboarding never touches the name from sign-up.
  expect((db.profiles[0] as Row).preferred_name).toBe('Jo')
})

test('the review screen has arrows, not Edit, and a row opens its screen', async ({ page }) => {
  const db = await start(page)
  ;(db.profiles[0] as Row).onboarding = {
    craft: ['product-manager'], goals: ['build-credibility'], audience: ['recruiters'], tone: ['personal'], topics: ['leadership'],
    frequency: '3', approval: 'i-will-review-every-post', workingPrefs: ['autoDraft=on', 'bestTimes=on', 'postingTime=09:00', 'timezone=UTC', 'postingDays=mon,tue'],
  }
  await page.goto('/onboarding')
  await expect(page.getByRole('heading', { name: 'Check your answers' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(0)
  await expect(page.getByText('3 posts a week · Review every post', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Change Your working preferences' }).click()
  await expect(page.getByRole('heading', { name: 'How should Hiba work for you?' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'How many times a week do you want to post?' }).getByRole('button', { name: '3 posts a week' }))
    .toHaveAttribute('aria-pressed', 'true')
})
