// Settings as a panel with card rows (HPD-194), with a stand-in Supabase.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, signInBefore } from './fake-supabase'
import type { Tables } from './fake-db'

const ME = { id: '99999999-9999-4999-8999-999999999999', email: 'settings@example.com' }

async function start(page: Page) {
  const db: Tables = {
    profiles: [{
      id: ME.id, first_name: 'Ada', last_name: 'Tester', preferred_name: 'Ada', onboarding_completed: true, draft_platforms: ['linkedin'],
      onboarding: { preferredName: 'Ada', craft: 'Engineer', goals: ['Grow my audience'] },
    }],
    ideas: [], posts: [], post_comments: [], post_versions: [], angles: [], notifications: [], images: [], linkedin_connections: [],
  }
  await signInBefore(page, ME)
  await fakeSupabase(page, {
    db,
    defaults: (_table, row) => ({ user_id: ME.id, ...row }),
    rpc: { is_admin: () => false, my_account_paused: () => false, my_allowances: () => [], search_posts: () => [] },
    functions: { linkedin: (_r, b) => ((b as Record<string, unknown>).action === 'status' ? { connected: false } : { version: 9, features: [] }) },
  })
  return db
}

const panel = (page: Page) => page.getByRole('dialog', { name: /./ })

test('Settings opens over the page, one topic at a time, with back and close', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/calendar')
  await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Settings' }).click()

  // Over the page you were on: the address keeps the page, and the first screen only lists where to go.
  await expect(page).toHaveURL(/\/dashboard\/calendar\?settings=menu$/)
  await expect(panel(page)).toHaveAccessibleName('Settings')
  const rows = panel(page).getByRole('list').getByRole('link')
  await expect(rows).toHaveCount(6)
  for (const [title, line] of [
    ['Profile', 'Your name and sign out'], ['Your voice', 'How I sound when I write for you'],
    ['Publishing', 'Where, how often and who approves'], ['Accounts', 'LinkedIn, X and Substack'],
    ['Notifications', 'What I tell you about'], ['Your data', 'Download it or delete your account'],
  ]) await expect(panel(page).getByRole('link', { name: new RegExp(title) })).toContainText(line)
  await expect(panel(page).getByRole('textbox')).toHaveCount(0)

  // Two levels down, then back up the same way.
  await panel(page).getByRole('link', { name: /Your voice/ }).click()
  await expect(panel(page)).toHaveAccessibleName('Your voice')
  await panel(page).getByRole('link', { name: /About you/ }).click()
  await expect(page).toHaveURL(/settings=about/)
  await expect(panel(page).getByText('Who you are. I use this in every draft.')).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Edit Preferred name' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Edit Your goals' })).toHaveCount(0)

  await panel(page).getByRole('button', { name: 'Back' }).click()
  await expect(panel(page)).toHaveAccessibleName('Your voice')
  await page.goBack()
  await expect(panel(page)).toHaveAccessibleName('Settings')
  await expect(panel(page).getByRole('button', { name: 'Back' })).toHaveCount(0)

  // Close returns to the page, and the browser back button does not reopen Settings.
  await panel(page).getByRole('button', { name: 'Close settings' }).click()
  await expect(page).toHaveURL(/\/dashboard\/calendar$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Escape closes; an unsaved change asks first', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/home?settings=content')
  await expect(panel(page)).toHaveAccessibleName('What you write about')
  await panel(page).getByRole('button', { name: 'Edit Your goals' }).click()
  await panel(page).getByRole('button', { name: 'Save' }).waitFor()
  await panel(page).getByRole('button', { name: /Build authority|Grow my audience|Add my own goal/ }).first().click()

  await panel(page).getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('alertdialog', { name: 'You have an unsaved change' })).toBeVisible()
  await page.getByRole('button', { name: 'Stay' }).click()
  await expect(panel(page)).toHaveAccessibleName('What you write about')
  await panel(page).getByRole('button', { name: 'Cancel' }).click()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/dashboard\/home$/)
})

test('old Settings links and links from other pages open the right screen', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/settings#settings-accounts')
  await expect(page).toHaveURL(/\/dashboard\/home\?settings=accounts$/)
  await expect(panel(page)).toHaveAccessibleName('Accounts')
  await expect(panel(page).getByRole('heading', { name: 'LinkedIn' })).toBeVisible()

  await page.goto('/dashboard/home?settings=data')
  await expect(panel(page).getByRole('heading', { name: 'Download your data' })).toBeVisible()
  await expect(panel(page).getByRole('heading', { name: 'Delete your account' })).toBeVisible()

  await page.goto('/dashboard/home?settings=profile')
  await expect(panel(page).getByRole('button', { name: 'Sign out' })).toBeVisible()
})
