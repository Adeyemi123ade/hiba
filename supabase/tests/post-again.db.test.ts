// "Post again" (migration 0029, HPD-209): a published LinkedIn post goes back to Approved, without its
// old LinkedIn link, and its approved comments are ready to go out again. Nobody else's post, and no
// other way back from published.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let me = '', other = ''
const asMe = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', me, sql, params)

async function publishedPost(owner: string) {
  const idea = (await db.query<{ id: string }>('insert into public.ideas (user_id, body) values ($1, $2) returning id', [owner, 'An idea'])).rows[0].id
  const post = (await db.query<{ id: string }>(`insert into public.posts (user_id, idea_id, platform, body, status)
    values ($1, $2, 'linkedin', 'My post', 'draft') returning id`, [owner, idea])).rows[0].id
  await db.query(`update public.posts set status = 'approved' where id = $1`, [post])
  await db.query(`update public.posts set status = 'published', external_id = 'urn:li:share:1',
    external_url = 'https://www.linkedin.com/feed/update/urn:li:share:1/' where id = $1`, [post])
  const c = (await db.query<{ id: string }>(`insert into public.post_comments (user_id, post_id, position, body)
    values ($1, $2, 1, 'A comment') returning id`, [owner, post])).rows[0].id
  await db.query(`update public.post_comments set status = 'approved' where id = $1`, [c])
  await db.query(`update public.post_comments set status = 'publishing' where id = $1`, [c])
  await db.query(`update public.post_comments set status = 'published', external_id = 'urn:li:comment:1', due_at = now() where id = $1`, [c])
  return { post, comment: c }
}

beforeAll(async () => {
  db = await databaseWithMigrations()
  const { rows } = await db.query<{ id: string }>(`insert into auth.users (email) values ('me@example.com'), ('other@example.com') returning id`)
  ;[me, other] = rows.map((r) => r.id)
}, 60_000)

describe('post again (HPD-209)', () => {
  it('puts my published post back to Approved, without the old link, and its comment back to Approved', async () => {
    const { post, comment } = await publishedPost(me)
    expect((await asMe('select public.prepare_repost($1)', [post])).error).toBeUndefined()
    const p = (await db.query<Record<string, unknown>>('select status, external_id, external_url, published_at from public.posts where id = $1', [post])).rows[0]
    expect(p).toMatchObject({ status: 'approved', external_id: null, external_url: null, published_at: null })
    const c = (await db.query<Record<string, unknown>>('select status, external_id, published_at, due_at from public.post_comments where id = $1', [comment])).rows[0]
    expect(c).toMatchObject({ status: 'approved', external_id: null, published_at: null, due_at: null })
  })

  it("refuses someone else's post", async () => {
    const { post } = await publishedPost(other)
    expect((await asMe('select public.prepare_repost($1)', [post])).error).toMatch(/not allowed/)
    expect((await db.query<{ status: string }>('select status from public.posts where id = $1', [post])).rows[0].status).toBe('published')
  })

  it('a published post still cannot be moved back directly', async () => {
    const { post } = await publishedPost(me)
    expect((await asMe(`update public.posts set status = 'approved' where id = $1`, [post])).error).toMatch(/cannot move/)
  })

  it('Take it back: Posted again with the old link and the posted comment, as before', async () => {
    const { post, comment } = await publishedPost(me)
    await asMe('select public.prepare_repost($1)', [post])
    expect((await asMe('select public.undo_repost($1)', [post])).error).toBeUndefined()
    const p = (await db.query<Record<string, unknown>>('select status, external_id, external_url, repost_backup from public.posts where id = $1', [post])).rows[0]
    expect(p).toMatchObject({ status: 'published', external_id: 'urn:li:share:1',
      external_url: 'https://www.linkedin.com/feed/update/urn:li:share:1/', repost_backup: null })
    const c = (await db.query<Record<string, unknown>>('select status, external_id from public.post_comments where id = $1', [comment])).rows[0]
    expect(c).toMatchObject({ status: 'published', external_id: 'urn:li:comment:1' })
    // Nothing left to take back.
    expect((await asMe('select public.undo_repost($1)', [post])).error).toMatch(/nothing to take back/)
  })

  it('Take it back also works when the repost was rescheduled, and not for someone else', async () => {
    const { post } = await publishedPost(me)
    await asMe('select public.prepare_repost($1)', [post])
    await asMe(`update public.posts set status = 'scheduled', scheduled_for = now() + interval '1 day' where id = $1`, [post])
    expect((await runAs(db, 'authenticated', other, 'select public.undo_repost($1)', [post])).error).toMatch(/not allowed/)
    expect((await asMe('select public.undo_repost($1)', [post])).error).toBeUndefined()
    const p = (await db.query<Record<string, unknown>>('select status, scheduled_for from public.posts where id = $1', [post])).rows[0]
    expect(p).toMatchObject({ status: 'published', scheduled_for: null })
  })

  it('once posted again, there is nothing to take back', async () => {
    const { post } = await publishedPost(me)
    await asMe('select public.prepare_repost($1)', [post])
    await db.query(`update public.posts set status = 'published', external_id = 'urn:li:share:2' where id = $1`, [post])
    expect((await db.query<{ repost_backup: unknown }>('select repost_backup from public.posts where id = $1', [post])).rows[0].repost_backup).toBeNull()
  })

  it('refuses a post that is not published', async () => {
    const { post } = await publishedPost(me)
    await asMe('select public.prepare_repost($1)', [post])
    expect((await asMe('select public.prepare_repost($1)', [post])).error).toMatch(/Only a published LinkedIn post/)
  })
})
