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
  const start = page.getByRole('button', { name: /build your profile/i })
  await expect(start).toBeVisible()
  // Brand Identity Manager positioning (HPD-198).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Meet Hiba, your AI Brand Identity Manager.')
  // The terms box shows only when they were not accepted at sign-up (staging accounts accept them then).
  const terms = page.getByRole('checkbox')
  if (await terms.isVisible()) await terms.check()
  await start.click()
  const review = page.getByRole('heading', { name: 'Check your answers' })
  // "Step N of 12" in the header. Each pass waits for it to change, so a step is never read while the
  // previous one is still on screen (slow machines showed the old step's buttons for a moment).
  const stepNumber = page.getByRole('banner').locator('strong')
  for (let step = 0; step < 15; step++) {
    if (await review.isVisible()) break
    const form = page.locator('form')
    await expect(form.getByRole('heading', { level: 1 })).toBeVisible()
    const current = (await stepNumber.textContent())?.trim() ?? ''
    const skip = form.getByRole('button', { name: 'Skip for now' })
    if (await skip.isVisible()) {
      await skip.click()
    } else {
      const text = form.locator('input[type="text"], input:not([type]), textarea').first()
      const choice = form.getByRole('group').getByRole('button', { pressed: false }).first()
      if (await choice.isVisible().catch(() => false)) await choice.click()
      else if (await text.isVisible().catch(() => false)) await text.fill('Jo')
      await form.getByRole('button', { name: /continue|review my answers/i }).click()
    }
    // Wait until the next step (or the review screen) is showing.
    await expect(async () => {
      if (await review.isVisible()) return
      expect((await stepNumber.textContent())?.trim()).not.toBe(current)
    }).toPass({ timeout: 10_000 })
  }
  await page.getByRole('button', { name: 'Looks good, build my workspace' }).click()
  await expect(page.getByRole('heading', { name: 'Everything is ready.' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Enter My Workspace' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
}

/** Desktop: the sidebar. Phone: Settings, then Profile (HPD-190, HPD-194). */
export async function signOut(page: Page) {
  // The signed-in screens load in their own files (HPD-212): wait for the menu before choosing a way out.
  await expect(page.getByRole('navigation', { name: 'Main' }).filter({ visible: true })).toBeVisible()
  const visible = page.getByRole('button', { name: 'Sign out' }).filter({ visible: true })
  if (!(await visible.count())) {
    await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('dialog').getByRole('link', { name: /Profile/ }).click()
    await expect(page).toHaveURL(/settings=profile/)
  }
  await visible.first().click()
  await expect(page).toHaveURL(/\/auth/)
}
