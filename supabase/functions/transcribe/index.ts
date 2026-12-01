// Supabase Edge Function: turns a voice recording into text with OpenAI's transcription service.
// Replaces the browser's own voice typing, which mishears many accents.
//
// Security
// - Supabase checks the caller's login before this runs (verify_jwt = true in config.toml).
// - The database client acts AS THE CALLER, so Row Level Security applies. No service_role key.
// - The OpenAI key is the existing function secret OPENAI_API_KEY. It never reaches the browser.
// - Per-user limit: RATE_LIMIT_PER_HOUR recordings per hour. Recordings over MAX_BYTES are refused.
// - The recording is passed straight to OpenAI and is never stored or written to logs.
//
// Deploy:  npx supabase functions deploy transcribe --project-ref dyqmzgebcbalboecncjv
// Optional secret TRANSCRIBE_MODEL picks the model (default below). If OpenAI says that model is
// not available to the account, the function tries FALLBACK_MODEL once.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { audioCost, checkAllowance, isBusy, recordUsage, retryDelayMs } from '../_shared/usage.ts'

const RATE_LIMIT_PER_HOUR = 30
export const MAX_BYTES = 10 * 1024 * 1024
const TIMEOUT_MS = 60_000
const MODEL = Deno.env.get('TRANSCRIBE_MODEL') ?? 'gpt-4o-transcribe'
const FALLBACK_MODEL = 'whisper-1'

const cors = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Only Hiba's own addresses may call this from a browser (secret APP_ORIGINS, comma-separated,
// the same one LinkedIn sign-in uses). If it is not set, any address is allowed, as before.
// Every request also needs the person's login token, so this is an extra layer, not the only one.
const CORS_ORIGINS = (Deno.env.get('APP_ORIGINS') ?? Deno.env.get('ALLOWED_ORIGIN') ?? '')
  .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
function withOrigin(res: Response, origin: string | null): Response {
  const headers = new Headers(res.headers)
  headers.set('Access-Control-Allow-Origin',
    !CORS_ORIGINS.length ? '*' : origin && CORS_ORIGINS.includes(origin) ? origin : CORS_ORIGINS[0])
  headers.set('Vary', 'Origin')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

type ErrorCode =
  | 'bad_request' | 'unauthorized' | 'too_large' | 'rate_limited' | 'not_configured' | 'failed' | 'server_error' | 'busy'

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' },
  })
}
const fail = (status: number, code: ErrorCode) => reply(status, { error: code })

/** Audio types browsers record in (Chrome/Edge/Firefox: webm or ogg; Safari: mp4). */
const TYPES: Record<string, string> = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
}
export const extensionFor = (type: string) => TYPES[type.split(';')[0].trim().toLowerCase()] ?? null

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const plain = (v: string) => (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(v) ? v.replace(/-/g, ' ') : v)
const list = (v: unknown) =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string').map(plain).join(', ') : plain(str(v, 200))

/**
 * A short hint so names and work terms are spelled correctly. It only guides spelling;
 * it never adds words to the transcript.
 */
export function vocabularyHint(profile: Record<string, unknown> | null): string {
  const a = (profile?.onboarding ?? {}) as Record<string, unknown>
  const parts = [
    'A professional sharing an idea for a social media post, in English.',
    str(profile?.preferred_name, 60) ? `Speaker: ${str(profile?.preferred_name, 60)}.` : '',
    list(a.craft) ? `Work: ${list(a.craft)}.` : '',
    list(a.topics) ? `Topics: ${list(a.topics)}.` : '',
    'Terms may include: product manager, product discovery, user research, stakeholders, roadmap, MVP, LinkedIn, Substack, API.',
  ]
  return parts.filter(Boolean).join(' ').slice(0, 800)
}

type Result =
  | { ok: true; text: string; tokensIn: number; tokensOut: number; seconds: number | null }
  | { ok: false; modelProblem: boolean; busy: boolean; why: string; waitMs?: number }

/** One try, and one more after a short wait if OpenAI says it is busy. */
async function callOpenAI(key: string, model: string, audio: Blob, filename: string, prompt: string): Promise<Result> {
  const first = await callOnce(key, model, audio, filename, prompt)
  if (first.ok || !first.busy) return first
  await new Promise((r) => setTimeout(r, first.waitMs ?? 1500))
  return callOnce(key, model, audio, filename, prompt)
}

async function callOnce(key: string, model: string, audio: Blob, filename: string, prompt: string): Promise<Result> {
  const form = new FormData()
  form.append('file', audio, filename)
  form.append('model', model)
  form.append('language', 'en')
  form.append('response_format', 'json')
  if (prompt) form.append('prompt', prompt)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', signal: ctrl.signal, headers: { Authorization: `Bearer ${key}` }, body: form,
    })
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300)
      // Only the status and OpenAI's own message are logged, never the audio or the transcript.
      console.error('OpenAI transcription error', model, res.status, detail)
      const modelProblem = (res.status === 400 || res.status === 404) && /model/i.test(detail)
      const busy = isBusy(res.status, detail)
      return { ok: false, modelProblem, busy, why: `OpenAI transcription error ${res.status}`, ...(busy ? { waitMs: retryDelayMs(res) } : {}) }
    }
    const data = await res.json()
    const u = data?.usage
    return {
      ok: true,
      text: typeof data?.text === 'string' ? data.text.trim() : '',
      tokensIn: Number(u?.input_tokens) || 0,
      tokensOut: Number(u?.output_tokens) || 0,
      seconds: u?.type === 'duration' && Number(u?.seconds) > 0 ? Number(u.seconds) : null,
    }
  } catch (e) {
    console.error('OpenAI transcription request failed', e instanceof Error ? e.name : 'unknown')
    return { ok: false, modelProblem: false, busy: false, why: 'Could not reach OpenAI or it took too long' }
  } finally {
    clearTimeout(timer)
  }
}

Deno.serve(async (req) => withOrigin(await safely(req, 'transcribe', () => handle(req)), req.headers.get('origin')))

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail(405, 'bad_request')

  const auth = req.headers.get('Authorization')
  if (!auth) return fail(401, 'unauthorized')

  const length = Number(req.headers.get('content-length') ?? '0')
  if (length > MAX_BYTES + 64 * 1024) return fail(413, 'too_large')

  let audio: File
  // How long the recording is, as measured by the browser (used for the cost estimate only).
  let seconds = 0
  try {
    const form = await req.formData()
    const file = form.get('audio')
    if (!(file instanceof File)) return fail(400, 'bad_request')
    audio = file
    seconds = Math.min(330, Math.max(0, Number(form.get('seconds')) || 0))
  } catch {
    return fail(400, 'bad_request')
  }
  if (audio.size === 0) return fail(400, 'bad_request')
  if (audio.size > MAX_BYTES) return fail(413, 'too_large')
  const ext = extensionFor(audio.type)
  if (!ext) return fail(400, 'bad_request')

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userError } = await db.auth.getUser()
  if (userError || !userData.user) return fail(401, 'unauthorized')
  const userId = userData.user.id

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count, error: countError } = await db
    .from('transcription_requests').select('id', { count: 'exact', head: true }).gte('created_at', since)
  if (countError) return fail(500, 'server_error')
  if ((count ?? 0) >= RATE_LIMIT_PER_HOUR) return fail(429, 'rate_limited')
  const allowance = await checkAllowance(db, 'voice')
  if (!allowance.allowed) return reply(429, { error: 'daily_limit', nextAt: allowance.nextAt })

  const key = Deno.env.get('OPENAI_API_KEY')
  if (!key) return fail(503, 'not_configured')

  const { error: logError } = await db.from('transcription_requests').insert({ user_id: userId })
  if (logError) return fail(500, 'server_error')

  const { data: profile } = await db
    .from('profiles').select('preferred_name, onboarding').eq('id', userId).maybeSingle()
  const prompt = vocabularyHint(profile)
  const filename = `recording.${ext}`

  let model = MODEL
  let calls = 1
  let result = await callOpenAI(key, model, audio, filename, prompt)
  if (!result.ok && result.modelProblem && MODEL !== FALLBACK_MODEL) {
    model = FALLBACK_MODEL
    calls += 1
    result = await callOpenAI(key, model, audio, filename, prompt)
  }
  const audioSeconds = result.ok && result.seconds ? result.seconds : seconds
  await recordUsage(db, {
    userId, operation: 'voice', ok: result.ok, model, calls,
    input: result.ok ? result.tokensIn : 0, output: result.ok ? result.tokensOut : 0,
    audioSeconds, cost: result.ok ? audioCost(model, audioSeconds) : 0, error: result.ok ? undefined : result.why,
  })
  if (!result.ok) return fail(502, result.busy ? 'busy' : 'failed')
  return reply(200, { text: result.text })
}

// ---------- failures reach the admin page (HPD-183) ----------
// A server error is recorded in app_errors, as the caller, through report_app_error(): the area and
// the error code only. Never post text, tokens or other personal content. Best effort.
async function reportServerError(req: Request, area: string, res: Response | null, err?: unknown) {
  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anon = Deno.env.get('SUPABASE_ANON_KEY')
    if (!url || !anon) return
    let code = err ? (err instanceof Error ? err.message : String(err)) : `status ${res?.status}`
    if (res && !err) {
      try { code = String(((await res.clone().json()) as { error?: unknown }).error ?? code) } catch { /* not JSON */ }
    }
    const auth = req.headers.get('Authorization')
    const db = createClient(url, anon, { global: { headers: auth ? { Authorization: auth } : {} }, auth: { persistSession: false } })
    await db.rpc('report_app_error', { p_source: 'function', p_area: area, p_message: `${code}`.slice(0, 300) })
  } catch (e) {
    console.error('Reporting the error failed', e instanceof Error ? e.message : e)
  }
}

async function safely(req: Request, area: string, run: () => Promise<Response>): Promise<Response> {
  let res: Response
  try {
    res = await run()
  } catch (e) {
    console.error(`${area} crashed`, e instanceof Error ? e.message : e)
    await reportServerError(req, area, null, e)
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
  if (res.status >= 500) await reportServerError(req, area, res)
  return res
}
