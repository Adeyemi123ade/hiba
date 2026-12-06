// Two ordinary accounts, A and B: B can never read, change or delete A's data (pre-beta audit, HPD-204).
// Runs every migration on a throwaway Postgres, signed in as each account in turn.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let a = '', b = '', ideaA = '', postA = '', commentA = ''
const asA = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', a, sql, params)
const asB = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', b, sql, params)
const asVisitor = (sql: string, params: unknown[] = []) => runAs(db, 'anon', null, sql, params)
const rows = (r: { rows?: Record<string, unknown>[] }) => r.rows?.length ?? 0

beforeAll(async () => {
  db = await databaseWithMigrations()
  const users = await db.query<{ id: string }>(`insert into auth.users (email, email_confirmed_at) values
    ('a@example.com', now()), ('b@example.com', now()) returning id`)
  ;[a, b] = users.rows.map((r) => r.id)

  // A's own data, created the way the app creates it: signed in as A.
  const idea = await asA(`insert into public.ideas (user_id, body) values ($1, 'A private idea') returning id`, [a])
  ideaA = String(idea.rows![0].id)
  const post = await asA(`insert into public.posts (user_id, idea_id, platform, status, body) values ($1, $2, 'linkedin', 'needs_review', 'A private draft') returning id`, [a, ideaA])
  postA = String(post.rows![0].id)
  const comment = await asA(`insert into public.post_comments (user_id, post_id, position, body) values ($1, $2, 1, 'A private comment') returning id`, [a, postA])
  commentA = String(comment.rows![0].id)
  await db.query(`insert into public.linkedin_connections (user_id, member_id, access_token_enc, expires_at) values ($1, 'member-a', 'encrypted', now() + interval '30 days')`, [a])
  await db.query(`insert into storage.objects (bucket_id, name, owner) values ('post-images', $1, $2)`, [`${a}/photo.jpg`, a])
}, 60_000)

describe('account B cannot reach account A', () => {
  it('A sees their own idea, draft and comment (the setup works)', async () => {
    expect(rows(await asA('select id from public.ideas where id = $1', [ideaA]))).toBe(1)
    expect(rows(await asA('select id from public.posts where id = $1', [postA]))).toBe(1)
    expect(rows(await asA('select id from public.post_comments where id = $1', [commentA]))).toBe(1)
  })

  for (const [table, id] of [['ideas', () => ideaA], ['posts', () => postA], ['post_comments', () => commentA]] as const) {
    it(`B cannot read, change or delete A's ${table}`, async () => {
      expect(rows(await asB(`select * from public.${table} where id = $1`, [id()]))).toBe(0)
      expect(rows(await asB(`select * from public.${table}`))).toBe(0)
      expect(rows(await asB(`update public.${table} set body = 'changed by B' where id = $1 returning id`, [id()]))).toBe(0)
      expect(rows(await asB(`delete from public.${table} where id = $1 returning id`, [id()]))).toBe(0)
    })
  }

  it("A's content is unchanged after B's attempts", async () => {
    const { rows: r } = await db.query<{ body: string }>('select body from public.posts where id = $1', [postA])
    expect(r[0].body).toBe('A private draft')
  })

  it("B cannot see or remove A's LinkedIn connection", async () => {
    expect(rows(await asB('select * from public.linkedin_connections'))).toBe(0)
    expect(rows(await asB('delete from public.linkedin_connections where user_id = $1 returning user_id', [a]))).toBe(0)
  })

  it("B cannot attach A's idea or A's image to B's own post", async () => {
    const own = await asB(`insert into public.ideas (user_id, body) values ($1, 'B idea') returning id`, [b])
    expect((await asB(`insert into public.posts (user_id, idea_id, platform, status, body) values ($1, $2, 'linkedin', 'draft', 'x')`, [b, ideaA])).error).toBeTruthy()
    expect((await asB(`insert into public.posts (user_id, idea_id, platform, status, body, images) values ($1, $2, 'linkedin', 'draft', 'x', $3::jsonb)`,
      [b, own.rows![0].id, JSON.stringify([{ path: `${a}/photo.jpg` }])])).error).toBeTruthy()
  })

  it('B cannot create rows in A\'s name', async () => {
    expect((await asB(`insert into public.ideas (user_id, body) values ($1, 'pretending to be A')`, [a])).error).toBeTruthy()
  })

  it("B cannot list or open A's private files", async () => {
    expect(rows(await asB(`select * from storage.objects where bucket_id = 'post-images'`))).toBe(0)
  })

  it('a signed-out visitor sees nothing', async () => {
    for (const table of ['ideas', 'posts', 'post_comments', 'linkedin_connections', 'profiles']) {
      const r = await asVisitor(`select * from public.${table}`)
      expect(r.error ?? rows(r) === 0).toBeTruthy()
    }
  })
})
