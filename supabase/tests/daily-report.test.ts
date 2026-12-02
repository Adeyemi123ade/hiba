// The daily problem email (supabase/functions/daily-report, HPD-183): the real function file with a
// pretend database and a pretend email service. Nothing leaves this computer.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env, served } from './deno-stub'
import type { Summary } from '../functions/daily-report/index.ts'

let summary: Summary
const inserts: Record<string, unknown>[] = []
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async () => ({ data: summary, error: null }),
    from: () => ({ insert: async (row: Record<string, unknown>) => { inserts.push(row); return { error: null } } }),
  }),
}))
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }))

const SECRET = 'a-long-shared-publisher-secret-1234'
const run = (headers: Record<string, string> = { 'x-publisher-secret': SECRET }) =>
  served()(new Request('https://example.test/daily-report', { method: 'POST', headers }))
const fine = (): Summary => ({
  errors: 0, top_errors: [], publish_failures: 0, ai_failures: 0, publisher_last_run: new Date().toISOString(),
  overdue_posts: 0, expired_linkedin: 1, new_users: 2, admin_emails: ['techpath411@gmail.com'],
})
let problems: (s: Summary, now?: number) => string[]

beforeAll(async () => {
  env.set('PUBLISHER_SECRET', SECRET)
  env.set('SUPABASE_URL', 'https://example.supabase.co')
  env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-role')
  env.set('RESEND_API_KEY', 're_test')
  env.set('EXPORT_FROM_EMAIL', 'Hiba <no-reply@example.com>')
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ;({ problems } = await import('../functions/daily-report/index.ts'))
})
beforeEach(() => { summary = fine(); fetchMock.mockClear(); inserts.length = 0 })

describe('what counts as a problem', () => {
  it('a quiet day has none', () => {
    expect(problems(fine())).toEqual([])
  })

  it('a publisher that stopped more than 10 minutes ago, or never ran', () => {
    const now = Date.now()
    expect(problems({ ...fine(), publisher_last_run: new Date(now - 11 * 60_000).toISOString() }, now)[0]).toMatch(/Scheduled posts are not going out/)
    expect(problems({ ...fine(), publisher_last_run: new Date(now - 60_000).toISOString() }, now)).toEqual([])
    expect(problems({ ...fine(), publisher_last_run: null })[0]).toMatch(/never reported a run/)
  })

  it('late posts, failed publishing, failed AI and app errors', () => {
    const found = problems({
      ...fine(), overdue_posts: 2, publish_failures: 3, ai_failures: 1, errors: 4,
      top_errors: [{ area: 'linkedin', message: 'server_error', n: 4 }],
    })
    expect(found.join('\n')).toMatch(/2 scheduled post\(s\) are more than 10 minutes late/)
    expect(found.join('\n')).toMatch(/3 LinkedIn publishing attempt\(s\) failed/)
    expect(found.join('\n')).toMatch(/1 AI request\(s\) failed/)
    expect(found.join('\n')).toMatch(/linkedin: server_error \(4x\)/)
  })
})

describe('the daily run', () => {
  it('refuses a call without the shared secret', async () => {
    expect((await run({})).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends nothing on a quiet day', async () => {
    expect(await (await run()).json()).toEqual({ sent: false, reason: 'nothing failed' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('emails only the admins when something failed', async () => {
    summary = { ...fine(), publish_failures: 1 }
    expect(await (await run()).json()).toEqual({ sent: true, problems: 1 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    const mail = JSON.parse(String(init?.body))
    expect(mail.to).toEqual(['techpath411@gmail.com'])
    expect(mail.subject).toBe('Hiba: 1 problem(s) in the last day')
    expect(mail.text).toMatch(/\/admin/)
  })

  it('records it when the email could not be sent', async () => {
    summary = { ...fine(), errors: 1, top_errors: [{ area: 'page', message: 'x', n: 1 }] }
    fetchMock.mockResolvedValueOnce(new Response('no', { status: 500 }))
    expect((await run()).status).toBe(502)
    expect(inserts[0]).toMatchObject({ source: 'function', area: 'daily-report' })
  })
})
