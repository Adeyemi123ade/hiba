// HPD-206: Create account shows Terms and Privacy once (in the checkbox line); Sign in keeps them at the bottom.
import { expect, test } from '@playwright/test'
import { fakeSupabase } from './fake-supabase'

test.beforeEach(async ({ page }) => { await fakeSupabase(page, {}) })

test('Create account links Terms and Privacy once; Sign in still shows them', async ({ page }) => {
  await page.goto('/auth')
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveCount(1)
  await page.goto('/auth?mode=login')
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toHaveCount(1)
})

test('Create account: Continue with Google waits for the Terms tick; Sign in does not (HPD-207)', async ({ page }) => {
  await page.goto('/auth')
  const google = page.getByRole('button', { name: 'Continue with Google' })
  await expect(google).toBeDisabled()
  await page.getByRole('checkbox').check()
  await expect(google).toBeEnabled()
  await page.goto('/auth?mode=login')
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
})
