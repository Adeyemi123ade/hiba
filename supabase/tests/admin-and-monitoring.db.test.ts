// Database rules for the admin area, suspension, error log, heartbeat and audit log
// (migration 0026, HPD-183 / HPD-184). Runs every migration on a throwaway Postgres.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations, runAs } from './test-database'

let db: PGlite
let admin = '', user = '', other = ''
const asUser = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', user, sql, params)
const asAdmin = (sql: string, params: unknown[] = []) => runAs(db, 'authenticated', admin, sql, params)
const asService = (sql: string, params: unknown[] = []) => runAs(db, 'service_role', null, sql, params)
const count = async (sql: string, params: unknown[] = []) => Number((await db.query<{ n: number }>(sql, params)).rows[0].n)

beforeAll(async () => {
  db = await databaseWithMigrations()
  const { rows } = await db.query<{ id: string }>(`insert into auth.users (email, email_confirmed_at) values
    ('techpath411@gmail.com', now()), ('user@example.com', now()), ('other@example.com', null) returning id`)
  ;[admin, user, other] = rows.map((r) => r.id)
  // The migration adds the admin if the account exists; here the account is created afterwards.
  await db.exec(`insert into public.admin_users (user_id) select id from auth.users where lower(email) = 'techpath411@gmail.com'`)
}, 60_000)

describe('only admins see admin data', () => {
  for (const fn of ['admin_overview()', 'admin_list_users()', 'admin_recent_errors()', 'admin_audit_log()']) {
    it(`refuses ${fn} to a normal user and to a signed-out visitor`, async () => {
      expect((await asUser(`select public.${fn}`)).error).toMatch(/not allowed/)
      expect((await runAs(db, 'anon', null, `select public.${fn}`)).error).toBeTruthy()
    })
  }

  for (const table of ['admin_users', 'account_suspensions', 'audit_events', 'app_errors', 'system_heartbeats']) {
    it(`the browser can neither read nor write ${table}`, async () => {
      expect((await asUser(`select * from public.${table}`)).error).toBeTruthy()
      expect((await asUser(`insert into public.${table} default values`)).error).toBeTruthy()
    })
  }

  it('nobody can make themselves an admin from the browser', async () => {
    expect((await asUser('insert into public.admin_users (user_id) values ($1)', [user])).error).toBeTruthy()
    expect((await asUser('select public.is_admin() as a')).rows?.[0].a).toBe(false)
    expect((await asAdmin('select public.is_admin() as a')).rows?.[0].a).toBe(true)
  })

  it('the browser cannot run the publisher or fake its heartbeat', async () => {
    expect((await asUser('select public.claim_due_posts(5)')).error).toBeTruthy()
    expect((await asUser(`select public.record_heartbeat('publisher')`)).error).toBeTruthy()
    expect((await asAdmin('select public.daily_problem_summary()')).error).toBeTruthy()
  })

  it('shows the admin counts and a searchable user list, without post text', async () => {
    const overview = (await asAdmin('select public.admin_overview() as o')).rows?.[0].o as { users: { total: number; verified: number } }
    expect(overview.users).toMatchObject({ total: 3, verified: 2 })
    const found = await asAdmin(`select * from public.admin_list_users('user@', 50, 0)`)
    expect(found.rows).toHaveLength(1)
    expect(found.rows?.[0]).toMatchObject({ email: 'user@example.com', suspended: false, linkedin: 'none' })
    expect(Object.keys(found.rows?.[0] ?? {})).not.toContain('body')
  })
})

describe('suspending an account', () => {
  it('a normal user cannot suspend anyone, and an admin cannot suspend an admin', async () => {
    expect((await asUser('select public.admin_set_suspended($1, true)', [other])).error).toMatch(/not allowed/)
    expect((await asAdmin('select public.admin_set_suspended($1, true)', [admin])).error).toMatch(/admins cannot/)
  })

  it('pauses the account and its scheduled posts; reactivating restores them; both are logged', async () => {
    const idea = async (id: string) => (await db.query<{ id: string }>('insert into public.ideas (user_id, body) values ($1, $2) returning id', [id, 'An idea'])).rows[0].id
    await db.query(`insert into public.posts (user_id, idea_id, platform, body, status)
      values ($1, $2, 'linkedin', 'a', 'draft'), ($3, $4, 'linkedin', 'b', 'draft')`, [user, await idea(user), other, await idea(other)])
    await db.exec(`update public.posts set status = 'approved'`)
    await db.exec(`update public.posts set status = 'scheduled', scheduled_for = now() - interval '1 minute'`)

    expect((await asAdmin(`select public.admin_set_suspended($1, true, 'spam')`, [user])).error).toBeUndefined()
    expect((await asUser('select public.my_account_paused() as p')).rows?.[0].p).toBe(true)
    expect((await runAs(db, 'authenticated', other, 'select public.my_account_paused() as p')).rows?.[0].p).toBe(false)
    const claimed = await asService('select user_id from public.claim_due_posts(5)')
    expect(claimed.rows?.map((r) => r.user_id)).toEqual([other])

    expect((await asAdmin('select public.admin_set_suspended($1, false)', [user])).error).toBeUndefined()
    expect((await asService('select user_id from public.claim_due_posts(5)')).rows?.map((r) => r.user_id)).toEqual([user])

    const log = (await asAdmin('select event, actor_email, subject_email from public.admin_audit_log(50)')).rows ?? []
    expect(log).toContainEqual({ event: 'account_suspended', actor_email: 'techpath411@gmail.com', subject_email: 'user@example.com' })
    expect(log.map((e) => e.event)).toContain('account_reactivated')
  })
})

describe('error log, heartbeat and audit log', () => {
  it('records browser errors without the address details, at most 30 an hour per person', async () => {
    for (let i = 0; i < 35; i++) await asUser(`select public.report_app_error('browser', 'page', 'boom', '/dashboard/posts?code=secret#x')`)
    expect(await count('select count(*) as n from public.app_errors where user_id = $1', [user])).toBe(30)
    expect((await db.query<{ path: string }>('select distinct path from public.app_errors where user_id = $1', [user])).rows).toEqual([{ path: '/dashboard/posts' }])
    expect((await runAs(db, 'anon', null, `select public.report_app_error('browser', 'page', 'signed out')`)).error).toBeUndefined()
    await asUser(`select public.report_app_error('publisher', 'x', 'pretending')`)
    expect(await count(`select count(*) as n from public.app_errors where source = 'publisher'`)).toBe(0)
  })

  it('the publisher heartbeat and the daily summary reach the admin', async () => {
    expect((await asService(`select public.record_heartbeat('publisher', '{"posts":1}')`)).error).toBeUndefined()
    const health = ((await asAdmin('select public.admin_overview() as o')).rows?.[0].o as { health: Record<string, unknown> }).health
    expect(health.publisher_last_run).toBeTruthy()
    expect(health.errors_24h).toBe(31)
    const summary = (await asService('select public.daily_problem_summary() as s')).rows?.[0].s as Record<string, unknown>
    expect(summary).toMatchObject({ errors: 31, admin_emails: ['techpath411@gmail.com'] })
  })

  it('logs sign-ups, LinkedIn connect and disconnect, and publishing failures', async () => {
    await db.query(`insert into public.linkedin_connections (user_id, member_id, access_token_enc, expires_at) values ($1, 'm', 'enc', now() + interval '3 days')`, [other])
    await db.query('delete from public.linkedin_connections where user_id = $1', [other])
    const post = (await db.query<{ id: string }>('select id from public.posts where user_id = $1', [other])).rows[0].id
    await db.query(`insert into public.publish_attempts (user_id, post_id, outcome, detail) values ($1, $2, 'failed', 'LinkedIn said no')`, [other, post])
    const events = (await db.query<{ event: string }>('select event from public.audit_events')).rows.map((r) => r.event)
    expect(events).toEqual(expect.arrayContaining(['user_signed_up', 'admin_added', 'linkedin_connected', 'linkedin_disconnected', 'publish_failed']))
    expect(await count(`select count(*) as n from public.audit_events where event = 'user_signed_up'`)).toBe(3)
  })
})
