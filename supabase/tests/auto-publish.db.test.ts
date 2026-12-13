// Publish automatically (migration 0033, HPD-215): the app claims the next free posting slot for an
// automatic draft. One post per day, never someone else's post, and a held post (Needs review) is
// never scheduled. Automatic mode also changes the "ready for review" notification.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let me = '', other = ''
const asMe = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', me, sql, params)
const ZONE = 'Asia/Dubai'
const day = (n: number, hour = 9) => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  d.setUTCHours(hour - 4, 0, 0, 0) // 09:00 in Dubai (UTC+4)
  return d.toISOString()
}

async function post(owner: string, status = 'draft') {
  const idea = (await db.query<{ id: string }>('insert into public.ideas (user_id, body) values ($1, $2) returning id', [owner, 'An idea'])).rows[0].id
  return (await db.query<{ id: string }>(`insert into public.posts (user_id, idea_id, platform, body, status)
    values ($1, $2, 'linkedin', 'My post', $3) returning id`, [owner, idea, status])).rows[0].id
}
const claim = (id: string, slots: string[]) =>
  asMe('select public.schedule_post_auto($1, $2::timestamptz[], $3) as at', [id, `{${slots.join(',')}}`, ZONE])
const statusOf = async (id: string) =>
  (await db.query<{ status: string; scheduled_for: string | null }>('select status, scheduled_for from public.posts where id = $1', [id])).rows[0]

beforeAll(async () => {
  db = await databaseWithMigrations()
  const { rows } = await db.query<{ id: string }>(`insert into auth.users (email) values ('me@example.com'), ('other@example.com') returning id`)
  ;[me, other] = rows.map((r) => r.id)
  await db.query(`update public.profiles set onboarding = '{"approval":"publish-automatically"}' where id = $1`, [me])
}, 60_000)

describe('claiming the next free slot (HPD-215)', () => {
  it('schedules a draft straight away on the first free day', async () => {
    const id = await post(me)
    const res = await claim(id, [day(1), day(2)])
    expect(res.error).toBeUndefined()
    expect(new Date(String(res.rows?.[0].at)).toISOString()).toBe(day(1))
    expect(await statusOf(id)).toMatchObject({ status: 'scheduled' })
  })

  it('skips a day that already has a post and takes the next one', async () => {
    const id = await post(me)
    const res = await claim(id, [day(1), day(2), day(3)])
    expect(new Date(String(res.rows?.[0].at)).toISOString()).toBe(day(2))
  })

  it('a different time on a taken day still counts as taken', async () => {
    const id = await post(me)
    const res = await claim(id, [day(1, 18), day(2, 7), day(3, 18)])
    expect(new Date(String(res.rows?.[0].at)).toISOString()).toBe(day(3, 18))
  })

  it('changes nothing when no candidate is free', async () => {
    const id = await post(me)
    const res = await claim(id, [day(1), day(2)])
    expect(res.rows?.[0].at).toBeNull()
    expect(await statusOf(id)).toMatchObject({ status: 'draft', scheduled_for: null })
  })

  it('never schedules a held post (Needs review), or someone else\'s post', async () => {
    const held = await post(me, 'needs_review')
    expect((await claim(held, [day(30)])).rows?.[0].at).toBeNull()
    expect((await statusOf(held)).status).toBe('needs_review')
    const theirs = await post(other)
    expect((await claim(theirs, [day(31)])).rows?.[0].at).toBeNull()
    expect((await statusOf(theirs)).status).toBe('draft')
  })

  it('refuses times that are already gone', async () => {
    const id = await post(me)
    expect((await claim(id, [new Date(Date.now() - 60_000).toISOString()])).rows?.[0].at).toBeNull()
  })

  it('a signed-out visitor cannot call it', async () => {
    const id = await post(me)
    expect((await runAs(db, 'anon', null, 'select public.schedule_post_auto($1, $2::timestamptz[], $3)', [id, `{${day(40)}}`, ZONE])).error).toBeTruthy()
  })
})

describe('notifications in automatic mode (HPD-215)', () => {
  const notes = async (owner: string) =>
    (await db.query<{ message: string }>('select message from public.notifications where user_id = $1 order by created_at', [owner])).rows.map((r) => r.message)

  it('no "ready for review" for a post Hiba schedules itself; a held post gets its own message', async () => {
    await db.query('delete from public.notifications')
    await post(me)
    expect(await notes(me)).toEqual([])
    await post(me, 'needs_review')
    expect(await notes(me)).toEqual(['Hiba held a post for you to check before it goes out.'])
  })

  it('review mode keeps "ready for review"', async () => {
    await db.query('delete from public.notifications')
    await post(other)
    expect(await notes(other)).toEqual(['Your new drafts are ready for review.'])
  })
})
