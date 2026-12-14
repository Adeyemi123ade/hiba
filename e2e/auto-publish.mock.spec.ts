// Publish automatically (HPD-215, owner 13 Dec 2026): speak, tap Stop, and the post is written with
// the quality process and put on the next free slot, with no Approve. A typed idea needs one tap.
// A post the AI holds, or one that cannot be scheduled, stays in drafts with one plain line.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, signInBefore, type Fake } from './fake-supabase'
import { newId, type Row, type Tables } from './fake-db'

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

const ME = { id: '77777777-7777-4777-8777-777777777777', email: 'auto@example.com' }
const DRAFT = 'Two standing meetings went. Nobody missed them.'

async function start(page: Page, opts: { hold?: string; linkedin?: boolean; approval?: string } = {}): Promise<{ fake: Fake; db: Tables }> {
  const db: Tables = {
    profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: 'Jo', onboarding_completed: true, draft_platforms: ['linkedin'],
      onboarding: { approval: opts.approval ?? 'publish-automatically', workingPrefs: ['postingTime=09:00', 'timezone=UTC'] } }],
    ideas: [], posts: [], post_comments: [], post_versions: [], angles: [], notifications: [], images: [],
    linkedin_connections: opts.linkedin === false ? [] : [{ user_id: ME.id, member_id: 'm1', name: 'Jo Tester', picture: null,
      expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), connected_at: new Date().toISOString() }],
  }
  await signInBefore(page, ME)
  const fake = await fakeSupabase(page, {
    db,
    defaults: (table, row) => ({ ...(table === 'ideas' ? { id: newId(), source: 'typed', saved_at: null } : {}), user_id: ME.id, ...row }),
    rpc: {
      is_admin: () => false, my_account_paused: () => false, my_allowances: () => [], search_posts: () => [],
      schedule_post_auto: (_route, body) => {
        const b = body as { p_post: string; p_slots: string[] }
        const post = db.posts.find((p) => p.id === b.p_post)!
        Object.assign(post, { status: 'scheduled', scheduled_for: b.p_slots[0] })
        return b.p_slots[0]
      },
    },
    functions: {
      transcribe: () => ({ text: 'Cancelling standing meetings made us faster.' }),
      'generate-drafts': (_route, body) => {
        const b = body as Row
        if (b.mode === 'info') return { features: ['comments', 'comment-status', 'comments-add', 'auto-publish'] }
        if (typeof b.ideaId === 'string' && !b.mode) {
          const auto = b.auto === true && (opts.approval ?? 'publish-automatically') === 'publish-automatically'
          const post: Row = { id: newId(), user_id: ME.id, idea_id: b.ideaId, platform: 'linkedin', status: auto && opts.hold ? 'needs_review' : 'draft', title: null, body: DRAFT,
            images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
          db.posts.push(post)
          return auto ? { posts: [post], auto: true, hold: opts.hold ?? '' } : { posts: [post] }
        }
        return {}
      },
    },
  })
  return { fake, db }
}

const scheduleCalls = (fake: Fake) => fake.calls.filter((c) => c.kind === 'rpc' && c.name === 'schedule_post_auto')
const draftCall = (fake: Fake) => fake.calls.find((c) => c.kind === 'function' && c.name === 'generate-drafts' && (c.body as Row).ideaId)

test('speak, tap Stop: the post is written and scheduled on the next free slot, with no Approve', async ({ page }) => {
  const { fake, db } = await start(page)
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Stop' }).click()

  await expect(page.getByText(/^Scheduled for .+, your next preferred day and time\.$/)).toBeVisible({ timeout: 15_000 })
  expect((draftCall(fake)!.body as Row).auto).toBe(true)
  const slots = (scheduleCalls(fake)[0].body as { p_slots: string[]; p_zone: string })
  expect(slots.p_zone).toBe('UTC')
  // Candidates are one per day at 09:00, in order, the first one from now.
  expect(slots.p_slots.length).toBeGreaterThan(1)
  expect(slots.p_slots.every((s) => s.endsWith('T09:00:00.000Z'))).toBe(true)
  expect(db.posts[0]).toMatchObject({ status: 'scheduled', scheduled_for: slots.p_slots[0] })
  await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0)
})

test('a typed idea needs one tap on Draft my post, then schedules itself', async ({ page }) => {
  const { fake, db } = await start(page)
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made us faster.')
  // Nothing happens while typing.
  await page.waitForTimeout(500)
  expect(draftCall(fake)).toBeUndefined()
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText(/^Scheduled for /)).toBeVisible({ timeout: 15_000 })
  expect(db.posts[0].status).toBe('scheduled')
})

test('a post the AI holds is not scheduled: it waits for the person with the reason', async ({ page }) => {
  const { fake, db } = await start(page, { hold: 'Check the claim that meetings fell by 40%.' })
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings cut our meetings by 40%.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Hiba held this post for you to check before it goes out: Check the claim that meetings fell by 40%.')).toBeVisible({ timeout: 15_000 })
  expect(scheduleCalls(fake)).toHaveLength(0)
  expect(db.posts[0].status).toBe('needs_review')
})

test('without a LinkedIn connection the post stays in drafts, with one plain line', async ({ page }) => {
  const { fake, db } = await start(page, { linkedin: false })
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made us faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Connect LinkedIn in Settings so Hiba can schedule your posts automatically. It is saved in your drafts.')).toBeVisible({ timeout: 15_000 })
  expect(scheduleCalls(fake)).toHaveLength(0)
  expect(db.posts[0].status).toBe('draft')
})

test('review mode: drafting still starts by itself after Stop, but nothing is scheduled', async ({ page }) => {
  const { fake, db } = await start(page, { approval: 'i-will-review-every-post' })
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.locator('#draft-text')).toHaveValue(DRAFT, { timeout: 15_000 })
  expect((draftCall(fake)!.body as Row).auto).toBeUndefined()
  expect(scheduleCalls(fake)).toHaveLength(0)
  expect(db.posts[0].status).toBe('draft')
})
