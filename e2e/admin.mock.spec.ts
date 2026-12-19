// The admin page and paused accounts in a real browser (HPD-183, HPD-184), with a stand-in Supabase.
import { expect, test } from '@playwright/test'
import { fakeSupabase, signInBefore } from './fake-supabase'

const ADMIN = { id: '11111111-1111-4111-8111-111111111111', email: 'techpath411@gmail.com' }
const PERSON = { id: '22222222-2222-4222-8222-222222222222', email: 'tester@example.com' }
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

const overview = (publisherMinutesAgo: number) => ({
  users: { total: 12, verified: 10, active_7d: 5, new_7d: 3, suspended: 1,
    signups_by_day: [{ day: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), count: 2 }, { day: new Date(Date.now() - 864e5).toISOString().slice(0, 10), count: 1 }] },
  content: { ideas: 40, by_status: { draft: 6, needs_review: 2, approved: 3, scheduled: 4, published: 20, failed: 1 } },
  linkedin: { connected: 6, expired: 1, expiring_7d: 2, attempts_30d: 25, published_30d: 20, failed_30d: 2, retried_30d: 3 },
  health: { publisher_last_run: minutesAgo(publisherMinutesAgo), overdue_posts: 0, errors_24h: 2, ai_failures_24h: 0, publish_failures_24h: 1 },
})
const person = (suspended: boolean) => ({
  id: PERSON.id, email: PERSON.email, name: 'Test Person', created_at: minutesAgo(60 * 24 * 3), verified: true,
  last_sign_in_at: minutesAgo(30), last_activity_at: minutesAgo(45), onboarded: true, plan: 'free', linkedin: 'connected',
  posts: 7, published: 4, suspended, is_admin: false, total: 2,
})
const adminRow = { ...person(false), id: ADMIN.id, email: ADMIN.email, name: 'Learning', is_admin: true }

test('an admin sees usage, health, users, errors and the audit log, and can suspend someone', async ({ page }) => {
  let suspended = false
  await signInBefore(page, ADMIN)
  const fake = await fakeSupabase(page, {
    rpc: {
      is_admin: () => true,
      my_account_paused: () => false,
      admin_overview: () => overview(0.5),
      admin_list_users: () => [adminRow, person(suspended)],
      admin_recent_errors: () => [{ id: 1, created_at: minutesAgo(5), source: 'function', area: 'linkedin', message: 'server_error', path: null }],
      admin_audit_log: () => [{ id: 1, created_at: minutesAgo(2), event: 'user_signed_up', actor_email: PERSON.email, subject_email: PERSON.email, detail: {} }],
    },
    functions: { admin: (_r, body) => { suspended = (body as { action: string }).action === 'suspend'; return { ok: true } } },
  })

  await page.goto('/admin')
  await expect(page.getByText('Hiba admin')).toBeVisible()
  await expect(page.getByText('Running: last run just now')).toBeVisible()
  await expect(page.getByText('Registered')).toBeVisible()
  await expect(page.getByText('91%')).toBeVisible() // 20 published of 22 finished
  await expect(page.getByText('Test Person')).toBeVisible()
  await expect(page.getByText('linkedin', { exact: false }).first()).toBeVisible()
  await expect(page.getByText('Signed up: tester@example.com')).toBeVisible()
  // An admin row has no Suspend button: admins cannot be suspended.
  await expect(page.getByRole('button', { name: 'Suspend' })).toHaveCount(1)

  await page.screenshot({ path: `test-results/admin-${test.info().project.name}.png`, fullPage: true })

  await page.getByRole('button', { name: 'Suspend' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('Suspend Test Person?')).toBeVisible()
  await dialog.getByLabel('Reason (only admins see it)').fill('Spam posts')
  await dialog.getByRole('button', { name: 'Suspend' }).click()
  await expect(dialog).toBeHidden()
  expect(fake.calls.find((c) => c.kind === 'function' && c.name === 'admin')?.body)
    .toEqual({ action: 'suspend', userId: PERSON.id, reason: 'Spam posts' })
  await expect(page.getByRole('listitem').filter({ hasText: 'Test Person' }).getByText('Suspended', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible()
})

test('the admin page shows when the scheduled publisher has stopped', async ({ page }) => {
  await signInBefore(page, ADMIN)
  await fakeSupabase(page, {
    rpc: { is_admin: () => true, my_account_paused: () => false, admin_overview: () => overview(25), admin_list_users: () => [], admin_recent_errors: () => [], admin_audit_log: () => [] },
  })
  await page.goto('/admin')
  await expect(page.getByText('Stopped: last run 25 min ago')).toBeVisible()
  await expect(page.getByText('No users yet.')).toBeVisible()
  await expect(page.getByText('No errors recorded.')).toBeVisible()
})

test('someone who is not an admin gets "Page not found" and no admin data is asked for', async ({ page }) => {
  await signInBefore(page, PERSON)
  const fake = await fakeSupabase(page, { rpc: { is_admin: () => false, my_account_paused: () => false } })
  await page.goto('/admin')
  await expect(page.getByText('Page not found.')).toBeVisible()
  expect(fake.calls.filter((c) => c.name.startsWith('admin_'))).toEqual([])
})

test('a paused account is signed out and told so in one line', async ({ page }) => {
  await signInBefore(page, PERSON)
  const fake = await fakeSupabase(page, { rpc: { is_admin: () => false, my_account_paused: () => true } })
  await page.goto('/dashboard/home')
  await expect(page).toHaveURL(/\/auth$/)
  await expect(page.getByText('This account is paused. Contact support.')).toBeVisible()
  expect(fake.calls.some((c) => c.kind === 'auth' && c.name === 'logout')).toBe(true)
})

test('the Connected and Failed numbers open each user\'s accounts and the failure log in place (HPD-219)', async ({ page }) => {
  await signInBefore(page, ADMIN)
  const account = {
    platform: 'linkedin', account_id: 'Ab12Cd', display_name: 'Tess Tester', username: null, email: null, picture: null,
    status: 'connected', connected_at: minutesAgo(60 * 24 * 2), expires_at: new Date(Date.now() + 50 * 864e5).toISOString(),
    last_verified_at: minutesAgo(90), last_error: null, last_error_at: null,
  }
  const failure = {
    ref: 'publish-1', kind: 'publish', created_at: minutesAgo(30), user_id: PERSON.id, email: PERSON.email, user_name: 'Test Person',
    operation: 'publish_post', via: 'manual', platform: 'linkedin', account_name: 'Tess Tester', account_id: 'Ab12Cd', status: 'failed',
    error_code: 'linkedin_expired', message: 'Publish now: LinkedIn refused the access (401). The person must reconnect LinkedIn.',
    attempts: 1, later_status: null, later_at: null, model: null, idea_id: null, post_id: '33333333-3333-4333-8333-333333333333', comment_id: null, total: 1,
  }
  const fake = await fakeSupabase(page, {
    rpc: {
      is_admin: () => true,
      my_account_paused: () => false,
      admin_overview: () => overview(0.5),
      admin_list_users: () => [{ ...person(false), accounts: [account] }],
      admin_recent_errors: () => [],
      admin_audit_log: () => [],
      admin_failures: () => [failure],
      admin_failure_patterns: () => [{ kind: 'publish', operation: 'publish_post', status: 'failed', error_code: 'linkedin_expired', reason: failure.message, occurrences: 1, people: 1, first_at: failure.created_at, last_at: failure.created_at }],
    },
  })
  await page.goto('/admin')

  // No extra cards: the numbers themselves open.
  const connected = page.getByRole('button', { name: /Connected/ })
  await connected.click()
  await expect(connected).toHaveAttribute('aria-expanded', 'true')
  const accounts = page.locator('#admin-connected-panel')
  await expect(accounts.getByText(PERSON.email)).toBeVisible()
  await expect(accounts.getByText('Tess Tester')).toBeVisible()
  await expect(accounts.getByText(/account ID Ab12Cd/)).toBeVisible()

  await page.getByRole('button', { name: /^Failed/ }).click()
  await expect(accounts).toBeHidden()
  const log = page.locator('#admin-failed-panel')
  await expect(log.getByRole('button', { name: /Publish a post/ })).toBeVisible()
  await log.getByRole('button', { name: /Publish a post/ }).click()
  await expect(log.locator('dd', { hasText: 'Authentication' })).toBeVisible()
  await expect(log.getByText('linkedin_expired', { exact: true })).toBeVisible()
  await expect(log.getByText(/Tess Tester · ID Ab12Cd/)).toBeVisible()
  await page.screenshot({ path: `test-results/admin-failures-${test.info().project.name}.png`, fullPage: true })

  await log.getByLabel('Status').selectOption('clarification')
  await log.getByRole('button', { name: 'Show' }).click()
  await expect.poll(() => fake.calls.filter((c) => c.name === 'admin_failures').at(-1)?.body).toMatchObject({ p_status: 'clarification' })
})
