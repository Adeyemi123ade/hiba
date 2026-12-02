// Supabase Edge Function: suspend or reactivate an account from the admin page (HPD-184).
//
// Owner decisions, 2 Dec 2026: a suspended person is signed out and cannot sign in again; the
// sign-in page says "This account is paused. Contact support." Their scheduled posts wait.
// Nothing is deleted, and reactivating restores everything.
//
// How it works:
// 1. Supabase checks the caller's login before this runs (Verify JWT on).
// 2. The database decides whether the caller may do it: admin_set_suspended() runs AS THE CALLER
//    and refuses anyone who is not in admin_users, and any attempt to suspend an admin.
// 3. Only then is sign-in stopped (or allowed again) with the service role key. If that step
//    fails, the database change is undone so the two never disagree.
//
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase;
// APP_ORIGINS is already set for the other functions.
// Deploy: npx supabase functions deploy admin --project-ref <project ref>
import { createClient } from 'npm:@supabase/supabase-js@2'

// A ban this long is permanent in practice; reactivating lifts it.
const BAN = '876000h'

const cors = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const CORS_ORIGINS = (Deno.env.get('APP_ORIGINS') ?? Deno.env.get('ALLOWED_ORIGIN') ?? '')
  .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
function withOrigin(res: Response, origin: string | null): Response {
  const headers = new Headers(res.headers)
  headers.set('Access-Control-Allow-Origin',
    !CORS_ORIGINS.length ? '*' : origin && CORS_ORIGINS.includes(origin) ? origin : CORS_ORIGINS[0])
  headers.set('Vary', 'Origin')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

type ErrorCode = 'bad_request' | 'unauthorized' | 'forbidden' | 'server_error'
function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' },
  })
}
const fail = (status: number, code: ErrorCode) => reply(status, { error: code })

Deno.serve(async (req) => withOrigin(await handle(req), req.headers.get('origin')))

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail(405, 'bad_request')
  const auth = req.headers.get('Authorization')
  if (!auth) return fail(401, 'unauthorized')

  let body: { action?: unknown; userId?: unknown; reason?: unknown }
  try {
    body = await req.json()
  } catch {
    return fail(400, 'bad_request')
  }
  const action = body.action
  const userId = typeof body.userId === 'string' ? body.userId : ''
  if ((action !== 'suspend' && action !== 'reactivate') || !/^[0-9a-f-]{36}$/i.test(userId)) return fail(400, 'bad_request')
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 300) : null
  const suspend = action === 'suspend'

  const url = Deno.env.get('SUPABASE_URL')!
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  })
  const { error: dbError } = await asCaller.rpc('admin_set_suspended', { p_user_id: userId, p_suspend: suspend, p_reason: reason })
  if (dbError) {
    if (dbError.code === '42501') return fail(403, 'forbidden')
    console.error('admin: database change failed', dbError.message)
    return fail(500, 'server_error')
  }

  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { error: banError } = await service.auth.admin.updateUserById(userId, { ban_duration: suspend ? BAN : 'none' })
  if (banError) {
    console.error('admin: sign-in change failed', banError.message)
    await asCaller.rpc('admin_set_suspended', { p_user_id: userId, p_suspend: !suspend, p_reason: reason })
    await asCaller.rpc('report_app_error', { p_source: 'function', p_area: 'admin:suspend', p_message: banError.message.slice(0, 300) })
    return fail(500, 'server_error')
  }
  return reply(200, { ok: true, suspended: suspend })
}
