// The pre-testing changes (HPD-187 to HPD-190) in a real browser, with a stand-in Supabase and AI.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, signInBefore, type Fake } from './fake-supabase'
import { newId, type Row, type Tables } from './fake-db'

const ME = { id: '55555555-5555-4555-8555-555555555555', email: 'ux@example.com' }
const DRAFT = 'Last week I cancelled two standing meetings.\n\nNothing broke. The team shipped faster.'
const OPINION = 'Most standing meetings should not exist.\n\nCancel one this week and see who notices.'
const COMMENTS = ['Start with the meeting nobody would miss.', 'Ask the team first: they know which ones are empty.',
  'Keep one: the weekly check-in still earns its time.', 'Put the saved hour on the calendar so it stays free.', 'Try it for two weeks, then look back.',
  'Write down what each meeting was for.', 'Share the notes instead of the meeting.', 'A short written update beats a long call.',
  'Notice who speaks less in big meetings.', 'Protect one quiet morning a week.']

function freshDb(): Tables {
  return {
    profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: 'Jo', onboarding: {}, onboarding_completed: true, draft_platforms: ['linkedin'] }],
    ideas: [], posts: [], post_comments: [], post_versions: [], angles: [], notifications: [], images: [],
    linkedin_connections: [{ user_id: ME.id, member_id: 'm1', name: 'Jo Tester', expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), created_at: new Date().toISOString() }],
  }
}

const version = (postId: string, body: string, guidance: string | null, at: number) => ({
  id: newId(), user_id: ME.id, post_id: postId, title: null, body, source: 'ai', guidance, created_at: new Date(at).toISOString(),
})

function comment(postId: string, position: number, body: string) {
  return { id: newId(), user_id: ME.id, post_id: postId, position, body, status: 'draft', included: true,
    failure_reason: null, published_at: null, due_at: null, gap_seconds: null, updated_at: new Date().toISOString() }
}

/** The drafting function: a first draft, a rewrite from an angle, five comments, and N more comments. */
function drafting(db: Tables, body: Row): unknown {
  if (body.mode === 'info') return { features: ['comments', 'comment-status', 'comments-add'] }
  if (body.mode === 'comments' && typeof body.postId === 'string') {
    const count = Number(body.count)
    if (body.add === true) {
      const had = db.post_comments.filter((c) => c.post_id === body.postId)
      const added = COMMENTS.slice(had.length, had.length + count).map((text, i) => comment(body.postId as string, had.length + i + 1, text))
      db.post_comments.push(...added)
      return { comments: [...had, ...added] }
    }
    db.post_comments = db.post_comments.filter((c) => c.post_id !== body.postId)
    const list = COMMENTS.slice(0, count).map((text, i) => comment(body.postId as string, i + 1, text))
    db.post_comments.push(...list)
    return { comments: list }
  }
  if (typeof body.ideaId === 'string' && body.platform === 'linkedin' && typeof body.guidance === 'string') {
    const post = db.posts.find((p) => p.idea_id === body.ideaId)!
    post.body = OPINION
    db.post_versions.push(version(post.id as string, OPINION, body.guidance, Date.now()))
    return { posts: [post] }
  }
  if (typeof body.ideaId === 'string' && !body.mode) {
    const post: Row = {
      id: newId(), user_id: ME.id, idea_id: body.ideaId, platform: 'linkedin', status: 'needs_review', title: null, body: DRAFT,
      images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }
    db.posts.push(post)
    db.post_versions.push(version(post.id as string, DRAFT, null, Date.now() - 1000))
    return { posts: [post] }
  }
  return {}
}

async function start(page: Page): Promise<{ fake: Fake; db: Tables }> {
  const db = freshDb()
  await signInBefore(page, ME)
  const fake = await fakeSupabase(page, {
    db,
    defaults: (table, row) => {
      const owned = { user_id: ME.id, ...row }
      if (table === 'ideas') return { id: newId(), source: 'typed', saved_at: null, created_at: new Date().toISOString(), ...owned }
      return owned
    },
    rpc: {
      is_admin: () => false, my_account_paused: () => false, search_posts: () => [],
      // Plenty left: no counters may show.
      my_allowances: () => ['draft', 'rewrite', 'angles', 'comments', 'comment_rewrite', 'voice'].map((operation) => ({ operation, used: 1, per_day: 10, next_at: null })),
    },
    functions: {
      'generate-drafts': (_route, body) => drafting(db, body as Row),
      linkedin: (_route, body) => ((body as Row).action === 'status' ? { connected: true, name: 'Jo Tester' } : { version: 9, features: [] }),
    },
  })
  return { fake, db }
}

const drafts = (fake: Fake) => fake.calls.filter((c) => c.kind === 'function' && c.name === 'generate-drafts' && (c.body as Row).mode !== 'info')

test('capture shows only the box until there is text, then the actual counts and LinkedIn from Settings', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/capture')
  const box = page.locator('#idea')
  await expect(box).toHaveAttribute('placeholder', 'Speak or type')
  await expect(page.getByRole('button', { name: 'Draft my post' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save for later' })).toHaveCount(0)
  await expect(page.getByText(/characters left|left today|Write for/)).toHaveCount(0)

  await box.fill('Cancelling standing meetings made my team faster.')
  await expect(page.getByText('7 words · 49 characters')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Draft my post' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save for later' })).toBeVisible()
  await expect(page.getByText('Posting to')).toBeVisible()
  await expect(page.getByText('LinkedIn', { exact: true })).toBeVisible()
  await expect(page.getByText(/X thread|Substack/)).toHaveCount(0)
  await expect(page.getByText(/left today/)).toHaveCount(0)
})

test('phone: the bottom menu steps aside while typing, so it never covers the text, and comes back after', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'The bottom menu is only on phones')
  await start(page)
  await page.goto('/dashboard/capture')
  const menu = page.getByRole('navigation', { name: 'Main' })
  await expect(menu).toBeVisible()
  await page.locator('#idea').click()
  await expect(menu).toBeHidden()
  await page.locator('#idea').pressSequentially('Typing an idea')
  await expect(menu).toBeHidden()
  await page.locator('#idea').blur()
  await expect(menu).toBeVisible()
})

test('phone: the line being typed stays above the keyboard while the idea grows (owner, 19 Dec 2026)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'The keyboard is only on phones')
  await start(page)
  await page.goto('/dashboard/capture')
  const box = page.locator('#idea')
  await box.click()
  // The keyboard takes the lower half of the screen.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.width, height: 380 })
  // Where the cursor's line ends on screen, measured with an invisible copy of the box.
  const lineInView = () => page.evaluate(() => {
    const el = document.querySelector('#idea') as HTMLTextAreaElement
    const style = getComputedStyle(el)
    const copy = document.createElement('div')
    for (const p of ['boxSizing', 'width', 'padding', 'border', 'font', 'lineHeight', 'letterSpacing', 'wordSpacing'] as const) copy.style[p] = style[p]
    Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' })
    copy.textContent = el.value.slice(0, el.selectionEnd)
    const mark = document.createElement('span')
    mark.textContent = '\u200b'
    copy.appendChild(mark)
    document.body.appendChild(copy)
    const lineBottom = el.getBoundingClientRect().top + mark.offsetTop - el.scrollTop + parseFloat(style.lineHeight)
    copy.remove()
    const vv = window.visualViewport!
    return lineBottom <= vv.offsetTop + vv.height && lineBottom > vv.offsetTop
  })
  for (let i = 1; i <= 14; i++) {
    await box.press('End')
    await box.pressSequentially(`Line ${i} of an idea that keeps growing`)
    await box.press('Enter')
    await expect.poll(lineInView).toBe(true)
  }
  await page.screenshot({ path: `test-results/typing-in-view-${info.project.name}.png` })
})

test('first draft: no earlier versions; one angle rewrites once; then earlier versions appear', async ({ page }) => {
  const { fake } = await start(page)
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made my team faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Nothing broke. The team shipped faster.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: /Earlier versions/ })).toHaveCount(0)
  await expect(page.getByText(/[0-9]+ words · [0-9]+ characters/).first()).toBeVisible()
  await expect(page.getByText(/ of 300 words| of 3000 characters/)).toHaveCount(0)

  // Choosing an angle writes nothing until the person confirms; then exactly one rewrite.
  const before = drafts(fake).length
  await page.getByRole('button', { name: 'Opinion', exact: true }).click()
  expect(drafts(fake).length).toBe(before)
  await page.getByRole('button', { name: 'Rewrite my draft as: Opinion' }).click()
  await expect(page.getByText('Most standing meetings should not exist.').first()).toBeVisible()
  const sent = drafts(fake).slice(before)
  expect(sent).toHaveLength(1)
  expect(String((sent[0].body as Row).guidance)).toMatch(/^Angle: Opinion\. /)
  await expect(page.getByRole('button', { name: 'Earlier versions' })).toBeVisible()

  // The other actions sit with it.
  await expect(page.getByRole('button', { name: 'Save this idea for later' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Capture another idea' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to Home' })).toBeVisible()
})

test('follow-up comments: the owner wording, and going from 5 to 10 writes only the 5 missing', async ({ page }) => {
  const { fake, db } = await start(page)
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made my team faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Nothing broke. The team shipped faster.')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Posts with personal follow-up engagement can attract deeper conversations.')).toBeVisible()
  await expect(page.getByText('Only the comments you approve are posted, one by one, after your post goes live.')).toBeVisible()

  await page.getByRole('button', { name: 'Write follow-up comments' }).click()
  await expect(page.getByText(COMMENTS[4])).toBeVisible()
  const firstFive = db.post_comments.map((c) => c.id)
  await page.getByRole('button', { name: 'Approve 5 comments' }).click()
  await expect.poll(() => db.post_comments.filter((c) => c.status === 'approved').length).toBe(5)

  await page.getByLabel('How many in total').selectOption('10')
  await page.getByRole('button', { name: 'Write 5 more' }).click()
  await expect(page.getByText(COMMENTS[9])).toBeVisible()
  const call = drafts(fake).filter((c) => (c.body as Row).mode === 'comments').at(-1)!
  expect(call.body).toMatchObject({ add: true, count: '5' })
  expect(db.post_comments).toHaveLength(10)
  // The first five are the same comments, still approved.
  expect(db.post_comments.slice(0, 5).map((c) => c.id)).toEqual(firstFive)
  expect(db.post_comments.slice(0, 5).every((c) => c.status === 'approved')).toBe(true)
  await expect(page.getByText(/left today|comment sets/)).toHaveCount(0)
  await expect(page.getByLabel('How many in total')).toHaveCount(0) // 10 is the most a post can have
})

test('final check: the schedule card is above the post, with the new LinkedIn wording', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made my team faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Nothing broke. The team shipped faster.')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Final check' })).toBeVisible()
  const schedule = await page.getByText('Schedule: when should it go out?').boundingBox()
  const post = await page.getByText('Nothing broke. The team shipped faster.').boundingBox()
  expect(schedule!.y).toBeLessThan(post!.y)
  await expect(page.getByText('Live posts on LinkedIn cannot be deleted by Hiba.')).toBeVisible()
  await expect(page.getByText('Hiba cannot delete the post from LinkedIn later.')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Publish now' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back to edit' })).toBeVisible()
})

test('Sign out: in the sidebar on a computer, inside Settings, Profile on a phone', async ({ page }, info) => {
  await start(page)
  await page.goto('/dashboard/home')
  const visibleSignOut = page.getByRole('button', { name: 'Sign out' }).filter({ visible: true })
  if (info.project.name === 'phone') {
    await expect(visibleSignOut).toHaveCount(0)
    await page.goto('/dashboard/home?settings=profile')
    await expect(visibleSignOut).toHaveCount(1)
  } else {
    await expect(visibleSignOut).toHaveCount(1)
  }
  await visibleSignOut.click()
  await expect(page).toHaveURL(/\/auth/)
})

test('Capture: one heading, topics fill the box with a starter, the box grows as you type (HPD-206)', async ({ page }) => {
  await start(page)
  await page.goto('/dashboard/capture')
  await expect(page.getByRole('heading', { name: /Share your moment, and I.ll help you turn it into a post/ })).toBeVisible()
  await expect(page.getByText(/Record your idea|Talk it through or type it/)).toHaveCount(0)
  const box = page.locator('#idea')
  await page.getByRole('group', { name: 'Pick a topic to start from' }).getByRole('button', { name: 'Practical lesson' }).click()
  await expect(box).toHaveValue(/^5 lessons I learned from \n\n1\.\n2\.\n3\.\n4\.\n5\./)
  await expect(page.getByRole('button', { name: 'Practical lesson' })).toHaveAttribute('aria-pressed', 'true')
  await expect(box).toBeFocused()

  // The box grows with the text: nothing scrolls inside it.
  const before = (await box.boundingBox())!.height
  await box.fill(Array.from({ length: 30 }, (_, i) => `Line ${i + 1} of my idea.`).join('\n'))
  const after = (await box.boundingBox())!.height
  expect(after).toBeGreaterThan(before)
  expect(await box.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)

  // With my own words in the box, a topic goes under them.
  await box.fill('My own thought.')
  await page.getByRole('button', { name: 'Personal story' }).click()
  await expect(box).toHaveValue(/^My own thought\.\n\nA moment from my work that stayed with me:/)
})

test('Capture topics: arrows scroll the row on a computer; none on a phone (HPD-207)', async ({ page }, info) => {
  await start(page)
  await page.goto('/dashboard/capture')
  const more = page.getByRole('button', { name: 'Show more topics' })
  if (info.project.name === 'phone') { await expect(more).toBeHidden(); return }
  await expect(page.getByRole('button', { name: 'Show earlier topics' })).toHaveCount(0)
  await more.click()
  await expect(page.getByRole('button', { name: 'Show earlier topics' })).toBeVisible()
})
