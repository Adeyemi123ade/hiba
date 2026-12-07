// Supabase Edge Function: a short daily email to Hiba's admins when something went wrong (HPD-183).
//
// Owner decision, 2 Dec 2026: problems are listed on the admin page and emailed to admins once a
// day, only when something failed. Users never see these alerts.
//
// Called once a day by the database (pg_cron, see supabase/sql/monitoring_cron.sql), not by a person.
// It refuses every request that does not carry the PUBLISHER_SECRET value, like the publisher.
//
// Secrets (already set for other functions): PUBLISHER_SECRET, RESEND_API_KEY, EXPORT_FROM_EMAIL.
// Provided by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Optional: APP_URL, the admin page link in the email (default https://hiba-neon.vercel.app).
// Deploy: npx supabase functions deploy daily-report --no-verify-jwt --project-ref <project ref>
import { createClient } from 'npm:@supabase/supabase-js@2'
import { brandedEmail, emailButton } from '../_shared/email-layout.ts'

/** The publisher runs every 15 seconds; no run for this long means it has stopped. */
export const PUBLISHER_STALE_MINUTES = 10

export interface Summary {
  errors: number
  top_errors: { area: string; message: string; n: number }[]
  publish_failures: number
  ai_failures: number
  publisher_last_run: string | null
  overdue_posts: number
  expired_linkedin: number
  new_users: number
  admin_emails: string[]
}

/** The problems worth an email, in plain words. Empty when the day went fine. */
export function problems(s: Summary, now = Date.now()): string[] {
  const out: string[] = []
  const last = s.publisher_last_run ? Date.parse(s.publisher_last_run) : NaN
  if (!Number.isFinite(last)) out.push('The scheduled publisher has never reported a run. Scheduled posts may not go out.')
  else if (now - last > PUBLISHER_STALE_MINUTES * 60_000) {
    out.push(`The scheduled publisher last ran ${new Date(last).toUTCString()}. Scheduled posts are not going out.`)
  }
  if (s.overdue_posts > 0) out.push(`${s.overdue_posts} scheduled post(s) are more than 10 minutes late.`)
  if (s.publish_failures > 0) out.push(`${s.publish_failures} LinkedIn publishing attempt(s) failed in the last 24 hours.`)
  if (s.ai_failures > 0) out.push(`${s.ai_failures} AI request(s) failed in the last 24 hours.`)
  if (s.errors > 0) {
    out.push(`${s.errors} app error(s) in the last 24 hours. Most common:`)
    for (const e of s.top_errors) out.push(`  - ${e.area}: ${e.message} (${e.n}x)`)
  }
  return out
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method' })
  const secret = Deno.env.get('PUBLISHER_SECRET') ?? ''
  if (secret.length < 24 || !sameSecret(req.headers.get('x-publisher-secret') ?? '', secret)) return json(401, { error: 'unauthorized' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await db.rpc('daily_problem_summary')
  if (error || !data) {
    console.error('daily-report: summary failed', error?.message)
    return json(500, { error: 'summary' })
  }
  const summary = data as Summary
  const found = problems(summary)
  if (found.length === 0) return json(200, { sent: false, reason: 'nothing failed' })
  if (summary.admin_emails.length === 0) return json(200, { sent: false, reason: 'no admins' })

  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('EXPORT_FROM_EMAIL')
  if (!key || !from) return json(503, { error: 'not_configured' })
  const adminPage = `${(Deno.env.get('APP_URL') ?? 'https://hiba-neon.vercel.app').replace(/\/+$/, '')}/admin`
  const footer = `Also today: ${summary.new_users} new sign-up(s), ${summary.expired_linkedin} expired LinkedIn connection(s).`
  const text = ['Hiba daily check: something needs a look.', '', ...found, '', footer, '', `Details: ${adminPage}`].join('\n')
  // HPD-207: the shared Hiba email card.
  const html = brandedEmail({
    appUrl: Deno.env.get('APP_URL') ?? undefined,
    heading: 'Daily check: something needs a look',
    content: `<ul style="margin:0 0 16px;padding-left:20px">${found.map((p) => `<li style="margin-bottom:6px">${escapeHtml(p)}</li>`).join('')}</ul>`
      + `<p style="margin:0 0 18px;color:#475569">${escapeHtml(footer)}</p><p style="margin:0">${emailButton(adminPage, 'Open the admin page')}</p>`,
  })

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: summary.admin_emails, subject: `Hiba: ${found.length} problem(s) in the last day`, text, html }),
  })
  if (!res.ok) {
    console.error('daily-report: Resend refused', res.status, (await res.text()).slice(0, 300))
    await db.from('app_errors').insert({ source: 'function', area: 'daily-report', message: `Daily email not sent (Resend ${res.status})` })
    return json(502, { error: 'send_failed' })
  }
  return json(200, { sent: true, problems: found.length })
})
