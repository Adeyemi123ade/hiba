// A stand-in for Supabase inside a browser test: answers the app's auth, database (REST/RPC) and
// Edge Function calls from plain data held in the test. Only what the tested screens use.
import type { Page, Route } from '@playwright/test'
import { handleRest, type Row, type Tables } from './fake-db'

export const SUPABASE = 'https://fake.supabase.test'
const STORAGE_KEY = 'sb-fake-auth-token'

export interface FakeUser { id: string; email: string }

export function sessionFor(user: FakeUser) {
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: `fake-access-${user.id}`,
    refresh_token: `fake-refresh-${user.id}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    user: {
      id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email,
      email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {},
      created_at: new Date().toISOString(),
    },
  }
}

/** Starts the page already signed in as `user` (as if they had signed in earlier on this device). */
export async function signInBefore(page: Page, user: FakeUser) {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(sessionFor(user))])
}

type Handler = (route: Route, body: unknown) => unknown | Promise<unknown>

/** Return this from a handler that answered the request itself (for example route.abort() for a dropped connection). */
export const HANDLED = Symbol('handled')

export interface Fake {
  rpc: Record<string, Handler>
  functions: Record<string, Handler>
  tables: Record<string, unknown>
  calls: { kind: 'rpc' | 'function' | 'rest' | 'auth' | 'storage'; name: string; body: unknown; method?: string }[]
  /** When set, the database API is answered from these tables (see fake-db.ts). */
  db?: Tables
  /** Fills in columns the real database would add on insert (defaults, owner). */
  defaults?: (table: string, row: Row) => Row
  /** Accounts that can sign in with email and password. */
  accounts?: { user: FakeUser; password: string }[]
}

/** Answers every Supabase call the page makes. Anything not listed gets an empty answer. */
export async function fakeSupabase(page: Page, setup: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = { rpc: {}, functions: {}, tables: {}, calls: [], ...setup }
  await page.route(`${SUPABASE}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    let body: unknown = null
    try { body = request.postDataJSON() } catch { body = null }
    const json = (status: number, data: unknown) =>
      route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) })

    const path = url.pathname
    if (path.startsWith('/rest/v1/rpc/')) {
      const name = path.slice('/rest/v1/rpc/'.length)
      fake.calls.push({ kind: 'rpc', name, body })
      const handler = fake.rpc[name]
      return handler ? json(200, await handler(route, body)) : json(200, null)
    }
    if (path.startsWith('/functions/v1/')) {
      const name = path.slice('/functions/v1/'.length)
      fake.calls.push({ kind: 'function', name, body })
      const handler = fake.functions[name]
      if (!handler) return json(404, { error: 'not_found' })
      const answer = await handler(route, body)
      return answer === HANDLED ? undefined : json(200, answer)
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice('/rest/v1/'.length)
      fake.calls.push({ kind: 'rest', name: table, body, method: request.method() })
      if (fake.db) {
        const res = handleRest(fake.db, request.method(), table, url, request.headers(), body, fake.defaults ?? ((_t, r) => r))
        return route.fulfill({
          status: res.status,
          headers: { ...cors, 'access-control-expose-headers': 'content-range', 'content-type': 'application/json', ...(res.headers ?? {}) },
          body: res.body === null && res.status === 204 ? '' : JSON.stringify(res.body),
        })
      }
      const rows = fake.tables[table] ?? []
      const single = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
      return json(200, single ? (Array.isArray(rows) ? rows[0] ?? null : rows) : rows)
    }
    // File uploads (post images): accepted and recorded, the bytes are not kept.
    if (path.startsWith('/storage/v1/object/')) {
      const name = path.slice('/storage/v1/object/'.length)
      // Listing a folder (the old online library): nothing there.
      if (name.startsWith('list/')) return json(200, [])
      fake.calls.push({ kind: 'storage', name, body: null, method: request.method() })
      return json(200, { Key: name })
    }
    if (path.startsWith('/auth/v1/')) {
      fake.calls.push({ kind: 'auth', name: path.slice('/auth/v1/'.length), body })
      if (path.endsWith('/logout')) return route.fulfill({ status: 204, headers: cors })
      if (path.endsWith('/token') && url.searchParams.get('grant_type') === 'password') {
        const { email, password } = (body ?? {}) as { email?: string; password?: string }
        const account = fake.accounts?.find((a) => a.user.email === email && a.password === password)
        return account
          ? json(200, sessionFor(account.user))
          : json(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      }
      if (path.endsWith('/user')) {
        const bearer = (request.headers()['authorization'] ?? '').replace(/^Bearer fake-access-/, '')
        const account = fake.accounts?.find((a) => a.user.id === bearer)
        return account ? json(200, sessionFor(account.user).user) : json(401, { msg: 'not signed in' })
      }
      return json(200, {})
    }
    return json(404, {})
  })
  return fake
}
