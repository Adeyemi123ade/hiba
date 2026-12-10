// The full journey in a real browser (HPD-185): sign in, onboarding, capture an idea, draft, edit,
// approve, follow-up comments, the final check, schedule, publish, sign out and sign in again.
// Supabase is a stand-in that remembers what the app saves (fake-db.ts); the AI and LinkedIn are
// answered by the stand-in too, so nothing is posted anywhere. The same journey against the real
// staging project is in journey.staging.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, type Fake } from './fake-supabase'
import { newId, type Row, type Tables } from './fake-db'
import { completeOnboarding, signIn, signOut } from './steps'

const ME = { id: '33333333-3333-4333-8333-333333333333', email: 'journey@example.com' }
const PASSWORD = 'Journey-Test-2026'
const DRAFT = 'Last week I cancelled two standing meetings.\n\nNothing broke. The team shipped faster.\n\nWhich meeting would you cancel first?'

function freshDb(): Tables {
  return {
    profiles: [{ id: ME.id, first_name: 'Jo', last_name: 'Tester', preferred_name: null, onboarding: {}, onboarding_completed: false, draft_platforms: ['linkedin'] }],
    ideas: [], posts: [], post_comments: [], post_versions: [], angles: [], notifications: [], images: [],
    linkedin_connections: [{ user_id: ME.id, member_id: 'm1', name: 'Jo Tester', expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), created_at: new Date().toISOString() }],
  }
}

async function start(page: Page): Promise<{ fake: Fake; db: Tables }> {
  const db = freshDb()
  const fake = await fakeSupabase(page, {
    db,
    accounts: [{ user: ME, password: PASSWORD }],
    defaults: (table, row) => {
      const owned = { user_id: ME.id, ...row }
      if (table === 'ideas') return { source: 'typed', saved_at: null, ...owned }
      if (table === 'posts') return { status: 'draft', images: [], attachment: null, title: null, scheduled_for: null, published_at: null, external_url: null, ...owned }
      return owned
    },
    rpc: {
      is_admin: () => false,
      my_account_paused: () => false,
      my_allowances: () => [],
      search_posts: () => db.posts.filter((p) => p.status !== 'archived'),
      // Like the database: approved comments of a live post get a time to go out.
      // Like the database (migration 0029): back to Approved without the old link; comments back in line.
      prepare_repost: (_r, body) => {
        const post = db.posts.find((p) => p.id === (body as Row).p_post_id)
        if (post) Object.assign(post, { status: 'approved', repost_backup: { external_url: post.external_url }, external_url: null, published_at: null })
        db.post_comments.filter((c) => c.post_id === post?.id && c.included).forEach((c) => Object.assign(c, { status: 'approved', due_at: null }))
        return null
      },
      undo_repost: (_r, body) => {
        const post = db.posts.find((p) => p.id === (body as Row).p_post_id)
        const url = (post?.repost_backup as Row | undefined)?.external_url ?? null
        if (post) Object.assign(post, { status: 'published', external_url: url, repost_backup: null })
        return url
      },
      queue_post_comments: (_r, body) => {
        const postId = (body as Row).p_post_id
        db.post_comments.filter((c) => c.post_id === postId && c.status === 'approved' && c.included)
          .forEach((c, i) => { c.due_at = new Date(Date.now() + (i + 1) * 30_000).toISOString() })
        return null
      },
    },
    functions: {
      'generate-drafts': (_route, body) => draftingStandIn(db, body as Row),
      linkedin: (_route, body) => linkedinStandIn(db, body as Row),
    },
  })
  return { fake, db }
}

/** What the drafting function returns: what it can do, a LinkedIn draft for the idea, or follow-up comments. */
function draftingStandIn(db: Tables, body: Row): unknown {
  if (body.mode === 'info') return { features: ['comments', 'comment-status'] }
  if (body.mode === 'comments' && typeof body.postId === 'string') {
    db.post_comments = db.post_comments.filter((c) => c.post_id !== body.postId)
    const comments = ['Start with the meeting nobody would miss.', 'Ask the team first: they know which ones are empty.',
      'Keep one: the weekly check-in still earns its time.', 'Put the saved hour on the calendar so it stays free.', 'Try it for two weeks, then look back.',
      'Write down what each meeting was for.', 'Share the notes instead of the meeting.']
      .slice(0, Number(body.count ?? 5))
      .map((text, position) => ({
        id: newId(), user_id: ME.id, post_id: body.postId, position, body: text, status: 'draft', included: true,
        failure_reason: null, published_at: null, due_at: null, gap_seconds: null, updated_at: new Date().toISOString(),
      }))
    db.post_comments.push(...comments)
    return { comments }
  }
  if (typeof body.ideaId === 'string' && !body.mode) {
    const post: Row = {
      id: newId(), user_id: ME.id, idea_id: body.ideaId, platform: 'linkedin', status: 'needs_review', title: null, body: DRAFT,
      images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }
    db.posts.push(post)
    return { posts: [post] }
  }
  return {}
}

let shares = 0
/** What the LinkedIn function returns. Nothing is posted anywhere. */
function linkedinStandIn(db: Tables, body: Row): unknown {
  if (body.action === 'info') return { version: 9, features: ['images', 'comments', 'multi-image', 'media'] }
  if (body.action === 'status') return { connected: true, name: 'Jo Tester', expiresAt: db.linkedin_connections[0]?.expires_at }
  if (body.action === 'publish') {
    const post = db.posts.find((p) => p.id === body.postId)
    const url = `https://www.linkedin.com/feed/update/urn:li:share:${++shares}`
    if (post) Object.assign(post, { status: 'published', published_at: new Date().toISOString(), external_url: url })
    // Like the real function: approved comments of the now-live post are queued to go out one by one.
    db.post_comments.filter((c) => c.post_id === body.postId && c.status === 'approved' && c.included)
      .forEach((c, i) => { c.due_at = new Date(Date.now() + (i + 1) * 30_000).toISOString() })
    return { published: true, url }
  }
  return {}
}

test('sign in, onboarding, capture, draft, approve, final check, publish, sign out and back in', async ({ page }) => {
  const { db, fake } = await start(page)

  // 1. Sign in. 2. Onboarding (first time only).
  await signIn(page, ME.email, PASSWORD)
  await completeOnboarding(page)
  expect(db.profiles[0].onboarding_completed).toBe(true)

  // 3. Capture an idea and ask for a draft.
  await page.goto('/dashboard/capture')
  await page.locator('#idea').fill('Cancelling standing meetings made my team faster.')
  await page.getByRole('button', { name: 'Draft my post' }).click()
  await expect(page.getByText('Nothing broke. The team shipped faster.')).toBeVisible({ timeout: 15_000 })
  expect(db.ideas).toHaveLength(1)

  // 4. Edit the draft.
  const editor = page.getByRole('textbox').filter({ hasText: 'Last week I cancelled' }).first()
  await editor.fill(`${DRAFT}

#leadership`)
  await expect.poll(() => db.posts[0].body, { timeout: 10_000 }).toContain('#leadership')

  // 5. Follow-up comments: write five, approve them.
  await page.getByLabel('How many').selectOption('5')
  await page.getByRole('button', { name: 'Write follow-up comments' }).click()
  await expect(page.getByText('Start with the meeting nobody would miss.')).toBeVisible()
  await page.getByRole('button', { name: 'Approve 5 comments' }).click()
  await expect.poll(() => db.post_comments.filter((c) => c.status === 'approved').length).toBe(5)

  // 6. Approve the post: it opens on the final check.
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Final check' })).toBeVisible()
  expect(db.posts[0].status).toBe('approved')
  await expect(page.getByText('#leadership')).toBeVisible()
  await page.screenshot({ path: 'test-results/j-final-check.png', fullPage: true })

  // 7. Publish now (the stand-in LinkedIn posts nothing).
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect.poll(() => db.posts[0].status).toBe('published')
  await page.screenshot({ path: 'test-results/j-published.png', fullPage: true })
  expect(fake.calls.filter((c) => c.kind === 'function' && c.name === 'linkedin' && (c.body as Row).action === 'publish')).toHaveLength(1)
  // The five approved comments are queued to go out under the post, one by one.
  await expect.poll(() => db.post_comments.filter((c) => c.due_at).length).toBe(5)

  // 8. Sign out, sign back in: everything is still there.
  await signOut(page)
  await signIn(page, ME.email, PASSWORD)
  await expect(page).toHaveURL(/\/dashboard\/home/)
  await page.goto('/dashboard/library')
  await expect(page.getByText('Last week I cancelled two standing meetings.').first()).toBeVisible()
})

test('Post again (HPD-209): a published post goes out again after one confirm, with the new link', async ({ page }) => {
  const { db, fake } = await start(page)
  db.profiles[0].onboarding_completed = true
  const ideaId = newId()
  db.ideas.push({ id: ideaId, user_id: ME.id, body: 'An idea', source: 'typed', saved_at: null, created_at: new Date().toISOString() })
  const postId = newId()
  db.posts.push({ id: postId, user_id: ME.id, idea_id: ideaId, platform: 'linkedin', status: 'published', title: null, body: DRAFT,
    images: [], attachment: null, scheduled_for: null, published_at: new Date().toISOString(),
    external_url: 'https://www.linkedin.com/feed/update/urn:li:share:old', created_at: new Date().toISOString(), updated_at: new Date().toISOString() })

  await signIn(page, ME.email, PASSWORD)
  await page.goto(`/dashboard/capture?idea=${ideaId}`)
  await expect(page.getByText('Posted on LinkedIn.')).toBeVisible({ timeout: 15_000 })

  // One confirm first; Cancel posts nothing.
  await page.getByRole('button', { name: 'Post again' }).click()
  await expect(page.getByText('Are you sure?')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(fake.calls.filter((c) => c.name === 'prepare_repost')).toHaveLength(0)

  // Yes opens the usual final posting screen, with Repost now and Reschedule.
  const oldUrl = db.posts[0].external_url
  await page.getByRole('button', { name: 'Post again' }).click()
  await page.getByRole('button', { name: 'Yes' }).click()
  await expect(page.getByRole('button', { name: 'Reschedule' })).toBeVisible()
  // Take it back: Posted again with the old link.
  await page.getByRole('button', { name: 'Take it back' }).click()
  await expect(page.getByRole('link', { name: 'View on LinkedIn' })).toHaveAttribute('href', oldUrl as string)
  expect(db.posts[0].status).toBe('published')

  await page.getByRole('button', { name: 'Post again' }).click()
  await page.getByRole('button', { name: 'Yes' }).click()
  await page.getByRole('button', { name: 'Repost now' }).click()
  await expect.poll(() => db.posts[0].external_url).toMatch(/urn:li:share:\d+$/)
  expect(db.posts[0].status).toBe('published')
  expect(fake.calls.filter((c) => c.name === 'prepare_repost')).toHaveLength(2)
  await expect(page.getByRole('link', { name: 'View on LinkedIn' })).toHaveAttribute('href', db.posts[0].external_url as string)
})
