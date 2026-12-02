// The admin Edge Function (supabase/functions/admin, HPD-184): suspend and reactivate.
// The real function file with a pretend Supabase. The database decides who is allowed (tested in
// admin-and-monitoring.db.test.ts); this checks that sign-in is only changed when it allowed it.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env, served } from './deno-stub'

let rpcError: { code?: string; message: string } | null = null
let banError: { message: string } | null = null
const rpcs: { name: string; args: Record<string, unknown> }[] = []
const bans: { id: string; ban: unknown }[] = []
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcs.push({ name, args })
      return { error: name === 'admin_set_suspended' && rpcs.filter((r) => r.name === name).length === 1 ? rpcError : null }
    },
    auth: { admin: { updateUserById: async (id: string, attrs: { ban_duration: unknown }) => { bans.push({ id, ban: attrs.ban_duration }); return { error: banError } } } },
  }),
}))

const USER = '6f9c2b1e-2f4a-4c1e-9a7b-0d3e5f6a7b8c'
const call = (body: unknown, auth = 'Bearer admin-jwt') =>
  served()(new Request('https://example.test/admin', {
    method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))

beforeAll(async () => {
  env.set('SUPABASE_URL', 'https://example.supabase.co')
  env.set('SUPABASE_ANON_KEY', 'anon')
  env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-role')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await import('../functions/admin/index.ts')
})
beforeEach(() => { rpcError = null; banError = null; rpcs.length = 0; bans.length = 0 })

describe('suspend and reactivate', () => {
  it('suspending records it in the database, then stops sign-in', async () => {
    const res = await call({ action: 'suspend', userId: USER, reason: 'spam' })
    expect(res.status).toBe(200)
    expect(rpcs[0]).toEqual({ name: 'admin_set_suspended', args: { p_user_id: USER, p_suspend: true, p_reason: 'spam' } })
    expect(bans).toEqual([{ id: USER, ban: '876000h' }])
  })

  it('reactivating lets the person sign in again', async () => {
    expect((await call({ action: 'reactivate', userId: USER })).status).toBe(200)
    expect(bans).toEqual([{ id: USER, ban: 'none' }])
  })

  it('a non-admin is refused by the database and sign-in is never touched', async () => {
    rpcError = { code: '42501', message: 'not allowed' }
    expect((await call({ action: 'suspend', userId: USER })).status).toBe(403)
    expect(bans).toEqual([])
  })

  it('if sign-in cannot be changed, the database change is undone and the failure recorded', async () => {
    banError = { message: 'auth down' }
    expect((await call({ action: 'suspend', userId: USER })).status).toBe(500)
    expect(rpcs.map((r) => [r.name, r.args.p_suspend])).toEqual([
      ['admin_set_suspended', true], ['admin_set_suspended', false], ['report_app_error', undefined]])
  })

  it('refuses requests without a login or with bad input', async () => {
    expect((await served()(new Request('https://example.test/admin', { method: 'POST', body: '{}' }))).status).toBe(401)
    expect((await call({ action: 'delete', userId: USER })).status).toBe(400)
    expect((await call({ action: 'suspend', userId: 'not-an-id' })).status).toBe(400)
    expect(rpcs).toEqual([])
  })
})
