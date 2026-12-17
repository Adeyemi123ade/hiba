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

/** A comment row as the server saves it. */
const commentRow = (postId: string, i: number, status: string): Row => ({
  id: newId(), user_id: ME.id, post_id: postId, position: i + 1, body: `Follow-up point ${i + 1} about the meetings we dropped.`,
  included: true, status, due_at: null, gap_seconds: null, failure_reason: null, published_at: null, updated_at: new Date().toISOString(),
})

/** `comments`: how many approved comments the server writes with an automatic post (HPD-218); 0 = it ran out of time. */
/** `pickImage`: the fake AI chooses the first approved image it is offered (HPD-223). */
async function start(page: Page, opts: { hold?: string; linkedin?: boolean; approval?: string; comments?: number; followUps?: 'off'; pickImage?: boolean } = {}): Promise<{ fake: Fake; db: Tables }> {
  const db: Tables = {
    profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: 'Jo', onboarding_completed: true, draft_platforms: ['linkedin'],
      onboarding: { approval: opts.approval ?? 'publish-automatically', workingPrefs: ['postingTime=09:00', 'timezone=UTC'], ...(opts.followUps ? { followUpComments: opts.followUps } : {}) } }],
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
        if (b.mode === 'info') return { features: ['comments', 'comment-status', 'comments-add', 'auto-publish', 'auto-comments'] }
        if (b.mode === 'comments') {
          const rows = Array.from({ length: Number(b.count) }, (_, i) => commentRow(String(b.postId), i, 'draft'))
          db.post_comments.push(...rows)
          return { comments: rows }
        }
        if (typeof b.ideaId === 'string' && !b.mode) {
          const auto = b.auto === true && (opts.approval ?? 'publish-automatically') === 'publish-automatically'
          const post: Row = { id: newId(), user_id: ME.id, idea_id: b.ideaId, platform: 'linkedin', status: auto && opts.hold ? 'needs_review' : 'draft', title: null, body: DRAFT,
            images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
          db.posts.push(post)
          const written = auto && !opts.hold && opts.followUps !== 'off' ? opts.comments ?? 10 : 0
          db.post_comments.push(...Array.from({ length: written }, (_, i) => commentRow(String(post.id), i, 'approved')))
          const offered = Array.isArray(b.images) ? (b.images as { id: string }[]) : []
          const image = opts.pickImage && offered[0] ? offered[0].id : ''
          return auto ? { posts: [post], auto: true, hold: opts.hold ?? '', comments: written, image } : { posts: [post] }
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

const commentCalls = (fake: Fake) => fake.calls.filter((c) => c.kind === 'function' && c.name === 'generate-drafts' && (c.body as Row).mode === 'comments')

async function typeAndDraft(page: Page) {
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made us faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText(/^Scheduled for /)).toBeVisible({ timeout: 15_000 })
}

test('an automatic post comes with 10 approved follow-up comments, with nothing to approve (HPD-218)', async ({ page }) => {
  const { fake, db } = await start(page)
  await typeAndDraft(page)
  expect(db.post_comments).toHaveLength(10)
  expect(db.post_comments.every((c) => c.status === 'approved')).toBe(true)
  expect(commentCalls(fake)).toHaveLength(0)
  await expect(page.getByRole('button', { name: /^Approve \d+ comment/ })).toHaveCount(0)
})

test('if the server had no time for the comments, the app writes 10 and approves them', async ({ page }) => {
  const { fake, db } = await start(page, { comments: 0 })
  await typeAndDraft(page)
  await expect.poll(() => db.post_comments.filter((c) => c.status === 'approved').length, { timeout: 10_000 }).toBe(10)
  expect((commentCalls(fake)[0].body as Row).count).toBe('10')
})

test('no automatic comments when follow-up comments are off, or when the post is held', async ({ page }) => {
  const off = await start(page, { followUps: 'off' })
  await typeAndDraft(page)
  await page.waitForTimeout(500)
  expect(off.db.post_comments).toHaveLength(0)
  expect(commentCalls(off.fake)).toHaveLength(0)
})

test('a held post gets no automatic comments', async ({ page }) => {
  const { fake, db } = await start(page, { hold: 'Check the 40% figure.' })
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made us faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText(/Hiba held this post for you to check/)).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(500)
  expect(db.post_comments).toHaveLength(0)
  expect(commentCalls(fake)).toHaveLength(0)
})

test('editing an automatic comment keeps it approved, so it still goes out', async ({ page }) => {
  const { db } = await start(page, { comments: 3 })
  await typeAndDraft(page)
  // The scheduled post opens on the final check, which lists the comments; Back to edit opens them.
  await expect(page.getByText('3 follow-up comments, posted under it one by one')).toBeVisible()
  await page.getByRole('button', { name: 'Back to edit' }).first().click()
  await page.getByRole('listitem').filter({ hasText: 'Follow-up point 1 about' }).getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Edit comment 1').fill('A sharper first point about the meetings we dropped.')
  await expect(page.getByText('Saving a change sends this comment back to draft.', { exact: false })).toHaveCount(0)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Comment saved. It goes out after your post.')).toBeVisible()
  expect(db.post_comments[0]).toMatchObject({ body: 'A sharper first point about the meetings we dropped.', status: 'approved' })
  // Still scheduled: editing a comment does not take the post off its slot.
  expect(db.posts[0].status).toBe('scheduled')
})

// HPD-223: images approved in Settings go on automatic posts. A 2x2 PNG stands in for a photo.
const uploads = (fake: Fake) => fake.calls.filter((c) => c.kind === 'storage' && !c.name.startsWith('sign/'))
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')

async function approveImages(page: Page, notes: string[]) {
  await page.goto('/dashboard/images')
  await page.getByLabel('Choose images to upload').setInputFiles(notes.map((_, i) => ({ name: `photo-${i + 1}.png`, mimeType: 'image/png', buffer: PNG })))
  await expect(page.getByRole('img')).toHaveCount(notes.length, { timeout: 10_000 })
  await page.goto('/dashboard/capture?settings=auto-images')
  await page.getByRole('button', { name: 'Add from your images' }).click()
  const picker = page.getByRole('dialog', { name: 'Choose from library' })
  for (const img of await picker.getByRole('button').filter({ has: page.locator('img') }).all()) await img.click()
  await picker.getByRole('button', { name: /^Use selected/ }).click()
  const boxes = page.getByRole('textbox', { name: 'What is in this image' })
  await expect(boxes).toHaveCount(notes.length)
  for (let i = 0; i < notes.length; i++) await boxes.nth(i).fill(notes[i])
  await expect(page.getByText('Saved on this device.')).toBeVisible()
}

test('an approved image the AI picks goes on the automatic post before it is scheduled (HPD-223)', async ({ page }) => {
  const { fake, db } = await start(page, { pickImage: true })
  await approveImages(page, ['me speaking at a product meetup'])
  await expect(page.getByRole('button', { name: 'Default' })).toBeVisible()
  await typeAndDraft(page)
  const sent = (draftCall(fake)!.body as Row).images as { id: string; note: string }[]
  expect(sent).toHaveLength(1)
  expect(sent[0].note).toBe('me speaking at a product meetup')
  expect(uploads(fake)).toHaveLength(1)
  const images = db.posts[0].images as { path: string; alt: string }[]
  expect(images).toHaveLength(1)
  expect(images[0].alt).toBe('me speaking at a product meetup')
  expect(db.posts[0].status).toBe('scheduled')
})

test('when the AI picks none, the default image goes on (HPD-223)', async ({ page }) => {
  const { fake, db } = await start(page, { pickImage: false })
  await approveImages(page, ['our team planning board'])
  await typeAndDraft(page)
  expect(uploads(fake)).toHaveLength(1)
  expect((db.posts[0].images as { alt: string }[])[0].alt).toBe('our team planning board')
})

test('without approved images, nothing is sent and no image is added (HPD-223)', async ({ page }) => {
  const { fake, db } = await start(page)
  await typeAndDraft(page)
  expect((draftCall(fake)!.body as Row).images).toBeUndefined()
  expect(uploads(fake)).toHaveLength(0)
  expect(db.posts[0].images).toEqual([])
})

