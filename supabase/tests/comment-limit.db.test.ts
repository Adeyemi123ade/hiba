// Owner, 10 Dec 2026 (migration 0030): comments 6 times in a row, then a 30-minute pause. Not 24 hours.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let me = ''

async function used(minutesAgo: number, times: number, operation = 'comments') {
  for (let i = 0; i < times; i++) {
    await db.query(`insert into public.ai_usage (user_id, operation, ok, created_at) values ($1, $2, true, now() - make_interval(mins => $3))`,
      [me, operation, minutesAgo])
  }
}

async function allowance(operation: string) {
  const res = await runAs(db, 'authenticated', me, 'select * from public.my_allowances()')
  return ((res.rows ?? []) as unknown as { operation: string; used: number; per_day: number; next_at: string | null }[]).find((r) => r.operation === operation)!
}

beforeAll(async () => {
  db = await databaseWithMigrations()
  me = (await db.query<{ id: string }>(`insert into auth.users (email) values ('me@example.com') returning id`)).rows[0].id
}, 60_000)

describe('comment sets: 6 in a row, then 30 minutes (0030)', () => {
  it('allows 6, then says when the next one frees up, about 30 minutes later', async () => {
    await used(31, 6) // a full set from over 30 minutes ago no longer counts
    expect(await allowance('comments')).toMatchObject({ used: 0, per_day: 6, next_at: null })
    await used(5, 5)
    expect(await allowance('comments')).toMatchObject({ used: 5, next_at: null })
    await used(1, 1)
    const a = await allowance('comments')
    expect(a).toMatchObject({ used: 6, per_day: 6 })
    const waitMin = (new Date(a.next_at!).getTime() - Date.now()) / 60_000
    expect(waitMin).toBeGreaterThan(20)
    expect(waitMin).toBeLessThanOrEqual(30)
  })

  it('other actions keep their 24-hour window', async () => {
    await used(60 * 5, 1, 'draft')
    expect((await allowance('draft')).used).toBe(1)
  })
})
