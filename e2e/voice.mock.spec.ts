// Voice in a real browser with a simulated microphone (HPD-187, HPD-188): record, pause, resume, stop,
// the 5 minute limit, and talking into a draft without losing its text. Transcription is a stand-in.
import { expect, test, type Page } from '@playwright/test'
import { HANDLED, fakeSupabase, signInBefore, type Fake } from './fake-supabase'
import { newId, type Row, type Tables } from './fake-db'

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

const ME = { id: '66666666-6666-4666-8666-666666666666', email: 'voice@example.com' }
const DRAFT = 'Last week I cancelled two standing meetings.'

async function start(page: Page, spoken: string[]): Promise<{ fake: Fake; db: Tables }> {
  const db: Tables = {
    profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: 'Jo', onboarding: {}, onboarding_completed: true, draft_platforms: ['linkedin'] }],
    ideas: [], posts: [], post_comments: [], post_versions: [], angles: [], notifications: [], images: [], linkedin_connections: [],
  }
  await signInBefore(page, ME)
  const fake = await fakeSupabase(page, {
    db,
    defaults: (table, row) => ({ ...(table === 'ideas' ? { id: newId(), source: 'typed', saved_at: null } : {}), user_id: ME.id, ...row }),
    rpc: { is_admin: () => false, my_account_paused: () => false, my_allowances: () => [], search_posts: () => [] },
    functions: {
      transcribe: () => ({ text: spoken.shift() ?? 'More words.' }),
      'generate-drafts': (_route, body) => {
        const b = body as Row
        if (b.mode === 'info') return { features: ['comments', 'comment-status', 'comments-add'] }
        if (typeof b.ideaId === 'string' && !b.mode) {
          const post: Row = { id: newId(), user_id: ME.id, idea_id: b.ideaId, platform: 'linkedin', status: 'needs_review', title: null, body: DRAFT,
            images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
          db.posts.push(post)
          return { posts: [post] }
        }
        return {}
      },
    },
  })
  return { fake, db }
}

const transcribeCalls = (fake: Fake) => fake.calls.filter((c) => c.kind === 'function' && c.name === 'transcribe').length

test('record, pause, resume and stop: nothing else shows while recording, then the idea is drafted by itself', async ({ page }) => {
  const { fake, db } = await start(page, ['Cancelling standing meetings made us faster.'])
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  // Nothing else while recording.
  await expect(page.getByRole('button', { name: 'Draft my post' })).toHaveCount(0)
  await expect(page.getByText(/words · /)).toHaveCount(0)

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText(/^Paused \d:\d\d$/)).toBeVisible()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Stop' }).click()

  // HPD-215: once the recording is text, drafting starts by itself (no Draft my post tap).
  await expect(page.locator('#draft-text')).toHaveValue(DRAFT, { timeout: 15_000 })
  expect(transcribeCalls(fake)).toBe(1)
  expect(db.ideas.map((i) => i.body)).toEqual(['Cancelling standing meetings made us faster.'])
  const draftCall = fake.calls.find((c) => c.kind === 'function' && c.name === 'generate-drafts' && (c.body as Row).ideaId)
  expect((draftCall?.body as Row).auto).toBeUndefined()
})

test('the X at the left of the wave cancels the recording: nothing is written down or kept', async ({ page }) => {
  const { fake } = await start(page, ['This should never appear.'])
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Cancel recording' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(transcribeCalls(fake)).toBe(0)
  await expect(page.locator('#idea')).toHaveValue('')
  await expect(page.getByText('Retry transcription')).toHaveCount(0)
})

test('recording stops by itself at 5 minutes and keeps what was said', async ({ page }) => {
  await page.clock.install()
  const { fake, db } = await start(page, ['Everything I said in five minutes.'])
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  // Let the real recorder capture a little sound first, then jump the page's clock past 5 minutes.
  await page.waitForTimeout(1200)
  await page.clock.fastForward('05:01')
  // The "stopped at 5 minutes" line shows only until drafting starts by itself (HPD-215), so the
  // test checks the outcome: the recording ended, was sent once, and everything was kept and drafted.
  await expect(page.getByText(/^Recording \d:\d\d$/)).toHaveCount(0)
  await expect.poll(() => transcribeCalls(fake), { timeout: 15_000 }).toBe(1)
  // Kept, and drafted by itself (HPD-215).
  await expect.poll(() => db.ideas.map((i) => i.body), { timeout: 15_000 }).toEqual(['Everything I said in five minutes.'])
  await expect(page.locator('#draft-text')).toHaveValue(DRAFT, { timeout: 15_000 })
})

test('talking into a draft adds to it and never deletes what is there', async ({ page }) => {
  const { db } = await start(page, ['The idea.', 'Nobody missed them.'])
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made us faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.locator('#draft-text')).toHaveValue(DRAFT, { timeout: 15_000 })

  await page.getByRole('button', { name: 'Talk to add to your draft' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.locator('#draft-text')).toHaveValue(`${DRAFT} The idea.`)
  await expect.poll(() => db.posts[0].body, { timeout: 10_000 }).toBe(`${DRAFT} The idea.`)
})

test('a failed transcription keeps the recording, even after a refresh, and Retry transcription drafts it (HPD-197)', async ({ page }) => {
  const { fake, db } = await start(page, [])
  // The connection drops for every try until it is switched back on.
  let online = false
  fake.functions.transcribe = async (route) => {
    if (!online) { await route.abort('connectionrefused'); return HANDLED }
    return { text: 'An idea I almost lost.' }
  }
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Stop' }).click()

  // One quiet second try, then a clear message, and no more sending.
  await expect(page.getByRole('alert')).toContainText('We could not reach Hiba. Your recording is kept.', { timeout: 15_000 })
  expect(transcribeCalls(fake)).toBe(2)
  await expect(page.getByRole('button', { name: 'Retry transcription' })).toBeVisible()

  // Recording again would replace it, so the mic asks to retry or remove first.
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await expect(page.getByRole('alert')).toContainText('Your last recording is not turned into text yet.')

  // Refresh: the recording is still on this device.
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('You have a recording that was not turned into text yet.')
  online = true
  await page.getByRole('button', { name: 'Retry transcription' }).click()
  // The text arrives and is drafted by itself (HPD-215).
  await expect(page.locator('#draft-text')).toHaveValue(DRAFT, { timeout: 15_000 })
  expect(db.ideas.map((i) => i.body)).toEqual(['An idea I almost lost.'])
  await expect(page.getByRole('button', { name: 'Retry transcription' })).toHaveCount(0)

  // Done: nothing is waiting after another refresh.
  await page.reload()
  await expect(page.getByText('You have a recording that was not turned into text yet.')).toHaveCount(0)
})

test('Remove recording throws the waiting recording away for good (HPD-197)', async ({ page }) => {
  const { fake } = await start(page, [])
  fake.functions.transcribe = async (route) => { await route.abort('connectionrefused'); return HANDLED }
  await page.goto('/dashboard/capture')
  await page.getByRole('button', { name: 'Talk instead of typing' }).click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Remove recording' }).click({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Retry transcription' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Talk instead of typing' })).toBeVisible()
  await expect(page.getByText('You have a recording that was not turned into text yet.')).toHaveCount(0)
})

test('onboarding: the same recorder as Capture, X throws it away unheard, Stop writes it down (HPD-213)', async ({ page }) => {
  const { fake, db } = await start(page, ['I help founders ship products people love.'])
  Object.assign(db.profiles[0], { onboarding_completed: false, terms_accepted_at: new Date().toISOString() })
  await page.goto('/onboarding')
  await page.getByRole('button', { name: /build your profile/i }).click()
  await page.locator('form').getByRole('group').getByRole('button').first().click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'How do you usually introduce yourself?' })).toBeVisible()
  const box = page.getByRole('textbox', { name: 'Your introduction' })

  // Started by mistake: the X stops it and nothing is sent or written.
  await page.getByRole('button', { name: 'Speak your answer' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toBeVisible()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Cancel recording' }).click()
  await expect(page.getByText(/^Recording \d:\d\d$/)).toHaveCount(0)
  await expect(box).toHaveValue('')
  expect(transcribeCalls(fake)).toBe(0)

  // Pause, Resume and Stop, as in Capture.
  await page.getByRole('button', { name: 'Speak your answer' }).click()
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText(/^Paused \d:\d\d$/)).toBeVisible()
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(box).toHaveValue('I help founders ship products people love.')
  expect(transcribeCalls(fake)).toBe(1)
})
