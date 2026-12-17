// Settings as a panel with card rows (HPD-194), with a stand-in Supabase.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, signInBefore } from './fake-supabase'
import type { Tables } from './fake-db'

const ME = { id: '99999999-9999-4999-8999-999999999999', email: 'settings@example.com' }

async function start(page: Page) {
  const db: Tables = {
    profiles: [{
      id: ME.id, first_name: 'Ada', last_name: 'Tester', preferred_name: 'Ada', onboarding_completed: true, draft_platforms: ['linkedin'],
      onboarding: { preferredName: 'Ada', craft: 'Engineer', goals: ['Grow my audience'], frequency: '3-5-times-per-week', approval: 'i-will-review-every-post' },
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
  await expect(rows).toHaveCount(7)
  for (const [title, line] of [
    ['Profile', 'Your name, email and sign out'], ['Your voice', 'How I sound when I write for you'],
    ['Content and drafting', 'Goals, audience, tone, topics and comments'], ['Posting rhythm', 'How often, which days and when'],
    ['Accounts', 'Your LinkedIn connection'], ['Notifications', 'What I tell you about'], ['Your data', 'Download it or delete your account'],
  ]) await expect(panel(page).getByRole('link', { name: new RegExp(title) })).toContainText(line)
  await expect(panel(page).getByRole('textbox')).toHaveCount(0)

  // Every answer is a card with its saved answer and an arrow (no Edit buttons), opening one question.
  await panel(page).getByRole('link', { name: /Your voice/ }).click()
  await expect(panel(page)).toHaveAccessibleName('Your voice')
  await expect(panel(page).getByRole('button', { name: /^Edit/ })).toHaveCount(0)
  await expect(panel(page).getByRole('link', { name: /Your profession/ })).toContainText('Engineer')
  // No name question here: the name comes from sign-up and is changed in Profile (HPD-213).
  await expect(panel(page).getByRole('link', { name: /Preferred name/ })).toHaveCount(0)
  await panel(page).getByRole('link', { name: /Your profession/ }).click()
  await expect(page).toHaveURL(/settings=q-craft/)
  await expect(panel(page)).toHaveAccessibleName('Your profession')

  await panel(page).getByRole('button', { name: 'Cancel' }).click()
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
  const isPhone = test.info().project.name === 'phone'
  if (isPhone) {
    // On a phone the back key steps back through the screens, so arrive from the screen above.
    await page.goto('/dashboard/home?settings=content')
    await panel(page).getByRole('link', { name: /Your goals/ }).click()
  } else {
    await page.goto('/dashboard/home?settings=q-goals')
  }
  await expect(panel(page)).toHaveAccessibleName('Your goals')
  await panel(page).getByRole('group').getByRole('button').first().click()

  // The Back arrow is for computers only; phones use their own back key (HPD-202).
  if (isPhone) {
    await expect(panel(page).getByRole('button', { name: 'Back' })).toBeHidden()
    await page.goBack()
  } else {
    await panel(page).getByRole('button', { name: 'Back' }).click()
  }
  await expect(page.getByRole('alertdialog', { name: 'You have an unsaved change' })).toBeVisible()
  await page.getByRole('button', { name: 'Stay' }).click()
  await expect(panel(page)).toHaveAccessibleName('Your goals')
  await panel(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(panel(page)).toHaveAccessibleName('Content and drafting')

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
  // LinkedIn only for testing; X and Facebook are greyed out as Coming soon; Substack is gone.
  await expect(panel(page).getByRole('list', { name: 'Coming soon' })).toContainText('X')
  await expect(panel(page).getByRole('list', { name: 'Coming soon' })).toContainText('Facebook')
  await expect(panel(page).getByText('Substack')).toHaveCount(0)

  await page.goto('/dashboard/home?settings=data')
  await expect(panel(page).getByRole('heading', { name: 'Download your data' })).toBeVisible()
  await expect(panel(page).getByRole('heading', { name: 'Delete your account' })).toBeVisible()

  await page.goto('/dashboard/home?settings=profile')
  await expect(panel(page).getByRole('heading', { name: 'Profile' })).toBeVisible()
})

test('Content and drafting: tone, topics and follow-up comments with their own heading (HPD-196)', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/home?settings=content')
  await expect(panel(page).getByText('What do you like writing about, why, and for whom.')).toBeVisible()
  await expect(panel(page).getByRole('link', { name: /Your tone/ })).toBeVisible()
  await expect(panel(page).getByRole('link', { name: /Topics you write about/ })).toBeVisible()
  await expect(panel(page).getByText(/vibe/i)).toHaveCount(0)
  await panel(page).getByRole('link', { name: /Follow-up comments/ }).click()
  await expect(panel(page).getByText('Posts with follow-up comments can attract deeper conversations.', { exact: false })).toBeVisible()
  await expect(panel(page).getByRole('switch', { name: 'Write follow-up comments' })).toHaveAttribute('aria-checked', 'true')
})

test('Posting rhythm: posts per week, preferred days, exact time and autopilot in one card (HPD-196)', async ({ page }) => {
  const db = await start(page)
  await page.goto('/dashboard/home?settings=rhythm')
  await expect(panel(page)).toHaveAccessibleName('Posting rhythm')
  // The earlier "3-5 times per week" answer reads as 4 a week.
  await expect(panel(page).getByText('4 a week')).toBeVisible()
  await panel(page).getByLabel('Posts per week').fill('2')
  await panel(page).getByRole('button', { name: 'Sat' }).click()
  await panel(page).getByLabel(/Preferred time/).fill('07:30')
  await panel(page).getByRole('switch', { name: 'Autopilot' }).click()
  await panel(page).getByRole('button', { name: 'Save rhythm' }).click()
  await expect(panel(page).getByRole('button', { name: 'Save rhythm' })).toBeDisabled()
  const saved = db.profiles[0].onboarding as Record<string, unknown>
  expect(saved.frequency).toBe('2')
  expect(saved.approval).toBe('publish-automatically')
  expect(saved.workingPrefs).toEqual(expect.arrayContaining(['postingTime=07:30', 'postingDays=mon,tue,wed,thu,fri,sat']))
})

test('Profile: the name is a row with an arrow (no Edit), the sign-up email is shown; on a phone Sign out is red, low and in view (HPD-207, HPD-217)', async ({ page }, info) => {
  await start(page)
  await page.goto('/dashboard/home?settings=profile')
  await expect(panel(page).getByRole('button', { name: /^Edit/ })).toHaveCount(0)
  await panel(page).getByRole('button', { name: /Your name: Ada Tester/ }).click()
  await expect(panel(page).getByLabel('First name')).toHaveValue('Ada')
  await panel(page).getByRole('button', { name: 'Cancel' }).click()
  // The sign-up email is shown under the name, read from the sign-in account; it is not edited here.
  await expect(panel(page).getByRole('heading', { name: 'Email' }).locator('..')).toContainText(ME.email)

  const signOut = panel(page).getByRole('button', { name: 'Sign out' })
  if (info.project.name !== 'phone') {
    // A computer has Sign out in the sidebar, so Profile does not repeat it.
    await expect(signOut).toBeHidden()
    return
  }
  await expect(signOut).toHaveClass(/bg-red-600/)
  // Low on the screen, yet fully above anything fixed at the bottom.
  const box = (await signOut.boundingBox())!
  const height = page.viewportSize()!.height
  expect(box.y + box.height).toBeLessThan(height - 80)
  expect(box.y).toBeGreaterThan(height * 0.6)
})

test('signed in: the landing page goes straight to Home, so Back does not leave through it (HPD-207)', async ({ page }) => {
  await start(page)
  await page.goto('/')
  await expect(page).toHaveURL(/\/dashboard\/home$/)
})

test('Drafting: Post length is a slider in steps of 50, 150 for new users, and is saved (HPD-211)', async ({ page }) => {
  const db = await start(page)
  await page.goto('/dashboard/home?settings=drafting')
  const slider = panel(page).getByRole('slider', { name: /Post length/ })
  await expect(slider).toHaveValue('150')
  await expect(panel(page).getByText('150 words')).toBeVisible()
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveValue('200')
  await expect(panel(page).getByText('200 words')).toBeVisible()
  await expect.poll(() => (db.profiles[0].onboarding as Record<string, unknown>).postLength).toBe('200')
  // The other answers are kept.
  expect((db.profiles[0].onboarding as Record<string, unknown>).preferredName).toBe('Ada')
  await page.screenshot({ path: 'test-results/settings-post-length.png' })
})
