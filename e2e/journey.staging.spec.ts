// The full journey against the STAGING Supabase project (HPD-185): real sign-in, real database,
// real drafting function and AI. Runs only when the E2E_* staging settings are present; never
// against production (it refuses the production project).
//
// What it does not do for real:
// - Email sign-up: the account is created directly (confirmed) through the staging admin key, because
//   free Supabase projects send only a few emails an hour. The sign-up screens are covered elsewhere.
// - LinkedIn: a placeholder connection is added, and the "Publish now" call is answered inside the
//   browser, so nothing is posted to any LinkedIn account.
// The account and everything it created are deleted at the end.
import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { completeOnboarding, signIn, signOut } from './steps'
import { TERMS_VERSION } from '../src/lib/legal'

const URL_ = process.env.E2E_SUPABASE_URL ?? ''
const SERVICE_KEY = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? ''
const PRODUCTION_REF = 'dyqmzgebcbalboecncjv'

test.skip(!URL_ || !SERVICE_KEY, 'Staging settings (E2E_SUPABASE_URL, E2E_SUPABASE_SERVICE_ROLE_KEY) are not set')
test.skip(URL_.includes(PRODUCTION_REF), 'Refusing to run the journey test against production')

const admin = () => createClient(URL_, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
const password = `Hiba-e2e-${Math.random().toString(36).slice(2, 10)}A1`
let userId = ''

test.beforeAll(async () => {
  const { data, error } = await admin().auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { first_name: 'E2E', last_name: 'Tester', terms_version: TERMS_VERSION },
  })
  if (error || !data.user) throw new Error(`Could not create the test account: ${error?.message}`)
  userId = data.user.id
})

test.afterAll(async () => {
  if (userId) await admin().auth.admin.deleteUser(userId)
})

test('staging: sign in, onboarding, capture, real draft, approve, final check, publish, sign out and back in', async ({ page }) => {
  test.setTimeout(240_000)

  await signIn(page, email, password)
  await completeOnboarding(page)

  // A placeholder LinkedIn connection, so the final check offers Publish now. The token is not real.
  const { error: connError } = await admin().from('linkedin_connections').insert({
    user_id: userId, member_id: 'e2e-member', name: 'E2E Tester', access_token_enc: 'v1:e2e:placeholder',
    expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), scope: 'openid profile w_member_social',
  })
  expect(connError).toBeNull()

  // Capture and draft with the real drafting function.
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling two standing meetings made my team faster, and nothing broke.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible({ timeout: 90_000 })

  // Approve: the final check opens.
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Final check' })).toBeVisible({ timeout: 30_000 })

  // Publish now: answered inside the browser, nothing goes to LinkedIn.
  let publishAsked = false
  await page.route('**/functions/v1/linkedin', async (route) => {
    const body = route.request().postDataJSON() as { action?: string } | null
    if (body?.action === 'info') return route.fulfill({ json: { version: 9, features: ['images', 'comments', 'multi-image', 'media'] } })
    if (body?.action === 'publish') { publishAsked = true; return route.fulfill({ json: { published: true, url: null } }) }
    return route.continue()
  })
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect.poll(() => publishAsked, { timeout: 30_000 }).toBe(true)

  // Sign out and back in: the post is still there.
  await signOut(page)
  await signIn(page, email, password)
  await expect(page).toHaveURL(/\/dashboard\/home/, { timeout: 30_000 })
  const { data: posts } = await admin().from('posts').select('id, status').eq('user_id', userId)
  expect(posts?.length).toBeGreaterThan(0)
})
