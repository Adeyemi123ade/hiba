// Failure log, connected accounts and clearer AI records (migration 0034, HPD-219).
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let admin = '', user = '', other = ''
let postId = '', otherPost = ''
const asUser = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', user, sql, params)
const asAdmin = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', admin, sql, params)

beforeAll(async () => {
  db = await databaseWithMigrations()
  const { rows } = await db.query<{ id: string }>(`insert into auth.users (email, email_confirmed_at) values
    ('owner@example.com', now()), ('user@example.com', now()), ('other@example.com', now()) returning id`)
  ;[admin, user, other] = rows.map((r) => r.id)
  await db.exec(`insert into public.admin_users (user_id) values ('${admin}')`)
  await db.query(`insert into public.linkedin_connections (user_id, member_id, name, access_token_enc, expires_at)
    values ($1, 'abc123', 'Ada Lovelace', 'CIPHERTEXT', now() + interval '30 days')`, [user])
  const idea = await db.query<{ id: string }>(`insert into public.ideas (user_id, body) values ($1, 'An idea') returning id`, [user])
  const post = await db.query<{ id: string }>(`insert into public.posts (user_id, idea_id, platform, status, body)
    values ($1, $2, 'linkedin', 'draft', 'Text') returning id`, [user, idea.rows[0].id])
  postId = post.rows[0].id
  const idea2 = await db.query<{ id: string }>(`insert into public.ideas (user_id, body) values ($1, 'x') returning id`, [other])
  const post2 = await db.query<{ id: string }>(`insert into public.posts (user_id, idea_id, platform, status, body)
    values ($1, $2, 'linkedin', 'draft', 'Text') returning id`, [other, idea2.rows[0].id])
  otherPost = post2.rows[0].id
  // A real failure, a clarifying question and a success, as the server records them.
  await asUser(`insert into public.ai_usage (user_id, operation, ok, model, calls, status, error_code, error, platform)
    values ($1, 'draft', false, 'm', 2, 'failed', 'ai_busy', 'OpenAI rate limit (429)', 'linkedin')`, [user])
  await asUser(`insert into public.ai_usage (user_id, operation, ok, model, calls, status, error_code, platform)
    values ($1, 'draft', false, 'm', 1, 'clarification', 'needs_clarification', 'linkedin')`, [user])
  await asUser(`insert into public.ai_usage (user_id, operation, ok, model, calls) values ($1, 'voice', true, 'm', 1)`, [user])
}, 60_000)

describe('AI records', () => {
  it('a row without a status gets one, and only an ok row can say it succeeded', async () => {
    await asUser(`insert into public.ai_usage (user_id, operation, ok, model, calls, status) values ($1, 'angles', false, 'm', 0, 'succeeded')`, [user])
    const r = await db.query<{ status: string }>(`select status from public.ai_usage where operation = 'angles'`)
    expect(r.rows[0].status).toBe('failed')
  })

  it('clarifying questions are not failures and do not use up the daily limit', async () => {
    const o = (await asAdmin('select public.admin_overview() as o')).rows?.[0].o as { health: Record<string, number> }
    expect(o.health.ai_failures_24h).toBe(2) // the rate limit and the angles row above
    expect(o.health.ai_clarifications_24h).toBe(1)
    const left = await asUser(`select used from public.my_allowances() where operation = 'draft'`)
    expect(left.rows?.[0].used).toBe(0)
  })
})

describe('failure log', () => {
  it('only admins can read it', async () => {
    expect((await asUser('select * from public.admin_failures()')).error).toMatch(/not allowed/)
    expect((await asUser('select * from public.admin_failure_patterns()')).error).toMatch(/not allowed/)
  })

  it('shows who, which account, what and why', async () => {
    const r = await asAdmin(`select * from public.admin_failures(p_operation => 'draft')`)
    expect(r.rows).toHaveLength(1)
    expect(r.rows?.[0]).toMatchObject({
      kind: 'ai', email: 'user@example.com', operation: 'draft', platform: 'linkedin', account_name: 'Ada Lovelace',
      account_id: 'abc123', status: 'failed', error_code: 'ai_busy', message: 'OpenAI rate limit (429)', attempts: 2,
    })
    expect(JSON.stringify(r.rows)).not.toContain('CIPHERTEXT')
  })

  it('filters clarifications, user and platform', async () => {
    expect((await asAdmin(`select * from public.admin_failures(p_status => 'clarification')`)).rows).toHaveLength(1)
    expect((await asAdmin(`select * from public.admin_failures(p_search => 'other@')`)).rows).toHaveLength(0)
    expect((await asAdmin(`select * from public.admin_failures(p_platform => 'x')`)).rows).toHaveLength(0)
  })

  it('records a "Publish now" failure for the person\'s own post only, with retries counted', async () => {
    await asUser(`select public.record_publish_failure($1, null, 'failed', 'linkedin_failed', 'LinkedIn refused the post (422).')`, [postId])
    await asUser(`select public.record_publish_failure($1, null, 'failed', 'x', 'not mine')`, [otherPost])
    await asUser(`select public.record_publish_failure($1, null, 'published', 'x', 'not a failure')`, [postId])
    const r = await asAdmin(`select * from public.admin_failures(p_operation => 'publish_post')`)
    expect(r.rows).toHaveLength(1)
    expect(r.rows?.[0]).toMatchObject({ via: 'manual', error_code: 'linkedin_failed', account_name: 'Ada Lovelace', attempts: 1 })
    expect((await asUser('insert into public.publish_attempts (user_id, post_id, outcome) values ($1, $2, \'failed\')', [user, postId])).error).toBeTruthy()
  })

  it('groups repeated reasons', async () => {
    await db.query(`insert into public.publish_attempts (user_id, post_id, outcome, detail) values
      ($1, $2, 'retry', 'LinkedIn is busy. Trying again in 5 minutes.'), ($1, $2, 'retry', 'LinkedIn is busy. Trying again in 15 minutes.')`, [user, postId])
    const r = await asAdmin('select * from public.admin_failure_patterns(30)')
    expect(r.rows?.find((p) => p.reason === 'LinkedIn is busy.')).toMatchObject({ occurrences: 2, people: 1 })
  })
})

describe('connected accounts', () => {
  it('a person sees their own accounts, without tokens or admin notes', async () => {
    const r = await asUser('select public.my_connected_accounts() as a')
    const list = r.rows?.[0].a as Record<string, unknown>[]
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ platform: 'linkedin', display_name: 'Ada Lovelace', account_id: 'abc123', status: 'connected' })
    expect(list[0]).not.toHaveProperty('last_error')
    expect(JSON.stringify(list)).not.toContain('CIPHERTEXT')
    expect((await runAs(db, 'authenticated', other, 'select public.my_connected_accounts() as a')).rows?.[0].a).toEqual([])
    expect((await asUser(`select public.connected_accounts_of($1, true)`, [other])).error).toBeTruthy()
  })

  it('admins see every user\'s accounts and can find people by the connected name', async () => {
    const r = await asAdmin(`select * from public.admin_list_users('Ada', 50, 0)`)
    expect(r.rows).toHaveLength(1)
    expect(r.rows?.[0].email).toBe('user@example.com')
    expect((r.rows?.[0]?.accounts as Record<string, unknown>[] | undefined)?.[0]).toMatchObject({ platform: 'linkedin', display_name: 'Ada Lovelace', last_error: null })
  })
})
