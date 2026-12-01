// Steps shared by the journey tests (with the stand-in Supabase and against staging).
import { expect, type Page } from '@playwright/test'

export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/auth')
  await page.getByRole('button', { name: /sign in/i }).first().click()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: /^sign in$/i }).click()
}

/** First visit: agree to the terms, answer every step (first choice, or skip when optional), build the workspace. */
export async function completeOnboarding(page: Page) {
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: /build your profile/i }).click()
  for (let step = 0; step < 15; step++) {
    if (await page.getByRole('heading', { name: 'Check your answers' }).isVisible()) break
    const form = page.locator('form')
    await expect(form.getByRole('heading', { level: 1 })).toBeVisible()
    if (await form.getByRole('button', { name: 'Skip for now' }).isVisible()) {
      await form.getByRole('button', { name: 'Skip for now' }).click()
      continue
    }
    const text = form.locator('input[type="text"], input:not([type]), textarea').first()
    const choice = form.getByRole('group').getByRole('button', { pressed: false }).first()
    if (await choice.isVisible().catch(() => false)) await choice.click()
    else if (await text.isVisible().catch(() => false)) await text.fill('Jo')
    await form.getByRole('button', { name: /continue|review my answers/i }).click()
  }
  await page.getByRole('button', { name: 'Looks good, build my workspace' }).click()
  await expect(page.getByRole('heading', { name: 'Everything is ready.' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Enter My Workspace' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/auth/)
}
