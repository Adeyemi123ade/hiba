// Signing in again opens the page the person was on, not always Home (HPD-186), with a stand-in Supabase.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase } from './fake-supabase'
import { signIn, signOut } from './steps'

const ME = { id: '44444444-4444-4444-8444-444444444444', email: 'return@example.com' }
const PASSWORD = 'Return-Test-2026'

async function start(page: Page) {
  return fakeSupabase(page, {
    accounts: [{ user: ME, password: PASSWORD }],
    tables: { profiles: [{ id: ME.id, user_id: ME.id, first_name: 'Jo', onboarding_completed: true, terms_version: null }] },
    rpc: { is_admin: () => false, my_account_paused: () => false, my_allowances: () => [], search_posts: () => [] },
  })
}

test('opening a page while signed out, then signing in, opens that page', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/calendar')
  await expect(page).toHaveURL(/\/auth$/)
  await signIn(page, ME.email, PASSWORD)
  await expect(page).toHaveURL(/\/dashboard\/calendar$/)
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible()
})

test('after pressing Sign out, the next sign-in opens Home', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/calendar')
  await expect(page).toHaveURL(/\/auth$/)
  await signIn(page, ME.email, PASSWORD)
  await expect(page).toHaveURL(/\/dashboard\/calendar$/)
  await signOut(page)
  await signIn(page, ME.email, PASSWORD)
  await expect(page).toHaveURL(/\/dashboard\/home$/)
})
