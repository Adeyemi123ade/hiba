// The Home dashboard (HPD-191) and the Calendar cards and Media name (HPD-192), with a stand-in Supabase.
import { expect, test, type Page } from '@playwright/test'
import { fakeSupabase, signInBefore } from './fake-supabase'
import { newId, type Row, type Tables } from './fake-db'

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

const ME = { id: '88888888-8888-4888-8888-888888888888', email: 'home@example.com' }
const LIVE_URL = 'https://www.linkedin.com/feed/update/urn:li:share:42'
const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

function post(status: string, body: string, extra: Row = {}): Row {
  return {
    id: newId(), user_id: ME.id, idea_id: newId(), platform: 'linkedin', status, title: null, body,
    images: [], attachment: null, scheduled_for: null, published_at: null, external_url: null, failure_reason: null,
    image_path: null, image_alt: null, idea_body: body, archived_from: null, archived_at: null,
    created_at: hoursFromNow(-48), updated_at: hoursFromNow(-1), ...extra,
  }
}

async function start(page: Page, posts: Row[]) {
  const db: Tables = {
    profiles: [{ id: ME.id, first_name: 'Sulaimon', preferred_name: 'sulaimon', onboarding: {}, onboarding_completed: true, draft_platforms: ['linkedin'] }],
    ideas: posts.map((p) => ({ id: p.idea_id, user_id: ME.id, body: p.body, created_at: p.created_at, posts: [] })),
    posts, post_comments: [], post_versions: [], angles: [], notifications: [], images: [],
    linkedin_connections: [{ user_id: ME.id, member_id: 'm1', name: 'Sulaimon', expires_at: hoursFromNow(24 * 30), created_at: hoursFromNow(-100) }],
  }
  await signInBefore(page, ME)
  await fakeSupabase(page, {
    db,
    rpc: {
      is_admin: () => false, my_account_paused: () => false, my_allowances: () => [],
      // Like the database: only the statuses asked for.
      search_posts: (_r, body) => db.posts.filter((p) => ((body as Row).p_statuses as string[]).includes(p.status as string)),
    },
    functions: { linkedin: (_r, b) => ((b as Row).action === 'status' ? { connected: true, name: 'Sulaimon' } : { version: 9, features: [] }) },
  })
  return db
}

const filled = () => [
  post('needs_review', 'First draft waiting for me.'),
  post('needs_review', 'Second draft waiting for me.'),
  post('approved', 'An approved post ready to go.'),
  post('scheduled', 'A post going out tomorrow.', { scheduled_for: hoursFromNow(26) }),
  post('published', 'What I posted yesterday.', { published_at: '2026-12-03T08:00:00.000Z', external_url: LIVE_URL, updated_at: hoursFromNow(-30) }),
]

test('Home: greeting, the big microphone with Speak or type, one card per kind of work, last published', async ({ page }) => {
  await start(page, filled())
  await page.goto('/dashboard/home')
  // Saved as "sulaimon": shown with a capital first letter (HPD-198).
  await expect(page.getByRole('heading', { level: 1 })).toContainText(', Sulaimon')
  await expect(page.getByText('Let the world hear a real moment or experience from your day that is worth sharing.')).toBeVisible()
  // HPD-206: only the big microphone and "Speak or type" stay on the card.
  await expect(page.getByRole('button', { name: 'Share your idea by voice' })).toBeVisible()
  await expect(page.getByText('Speak or type', { exact: true })).toBeVisible()
  await expect(page.getByText(/Share an idea by voice|Record an idea|Type it instead/)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Share your idea' })).toHaveCount(0)

  // The posts themselves are not listed on Home any more; the cards carry the counts.
  await expect(page.getByText('First draft waiting for me.')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Waiting for approval/ })).toContainText('2')
  await expect(page.getByRole('link', { name: /Ready to publish/ })).toContainText('1')
  await expect(page.getByRole('link', { name: /Recent posts/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Coming up this week/ })).toContainText('1')
  await expect(page.getByText(/X and Substack|X or Substack/)).toHaveCount(0)

  // Last published: its own card, with the real date and the real link.
  const last = page.getByRole('region', { name: 'Last published' })
  await expect(last).toContainText('Your last post went out at')
  await expect(last).toContainText(/3 December|December 3/)
  await expect(last.getByRole('link', { name: 'See it on LinkedIn' })).toHaveAttribute('href', LIVE_URL)
  await expect(page.getByRole('heading', { name: 'Your posting analytics' })).toBeVisible()
})

test('each card opens its list, with a way back to Home', async ({ page }) => {
  await start(page, filled())
  await page.goto('/dashboard/home')

  await page.getByRole('link', { name: /Waiting for approval/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/library\?status=review&from=home/)
  await expect(page.getByRole('link', { name: 'First draft waiting for me.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'An approved post ready to go.' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Home' }).click()
  await expect(page).toHaveURL(/\/dashboard\/home$/)

  await page.getByRole('link', { name: /Ready to publish/ }).click()
  await expect(page.getByRole('link', { name: 'An approved post ready to go.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'First draft waiting for me.' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open and post' })).toHaveAttribute('href', /\/dashboard\/capture\?idea=.*platform=linkedin/)
  await page.getByRole('link', { name: 'Back to Home' }).click()

  await page.getByRole('link', { name: /Recent posts/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/library\?from=home/)
  await expect(page.getByRole('link', { name: 'What I posted yesterday.' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Home' }).click()

  await page.getByRole('link', { name: /Coming up this week/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/calendar\?view=list/)
  await expect(page.getByText('A post going out tomorrow.')).toBeVisible()
  // Posted in the last 30 days is a card that opens on tap.
  await expect(page.getByText('What I posted yesterday.')).toBeHidden()
  await page.getByText('Posted in the last 30 days').click()
  await expect(page.getByText('What I posted yesterday.')).toBeVisible()
})

test('the big microphone starts listening; type puts the cursor in the box', async ({ page }) => {
  await start(page, [])
  await page.goto('/dashboard/home')
  await page.getByRole('button', { name: 'Share your idea by voice' }).click()
  await expect(page).toHaveURL(/\/dashboard\/capture$/)
  await expect(page.getByText(/Recording \d:\d\d/)).toBeVisible()
  await page.getByRole('button', { name: /Stop/ }).first().click()

  await page.goto('/dashboard/home')
  await page.getByRole('link', { name: 'type', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard\/capture$/)
  await expect(page.locator('#idea')).toBeFocused()
})

test('empty Home: Coming up stays, nothing pretends to be clickable, no made-up last post; Media in the menu', async ({ page }) => {
  await start(page, [])
  await page.goto('/dashboard/home')
  await expect(page.getByText('Nothing scheduled yet.')).toBeVisible()
  await expect(page.getByText('Your next idea could be the start of it.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Waiting for approval/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Last published' })).toContainText('Nothing published on LinkedIn from Hiba yet.')
  await expect(page.getByRole('link', { name: 'See it on LinkedIn' })).toHaveCount(0)

  await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name: 'Media' }).click()
  await expect(page).toHaveURL(/\/dashboard\/images/)
  await expect(page.getByRole('heading', { name: 'Media', level: 1 })).toBeVisible()
})
