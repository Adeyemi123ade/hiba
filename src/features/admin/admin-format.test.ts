import { describe, expect, it } from 'vitest'
import { ago, eventLabel, failureSource, failureStatusLabel, lastThirtyDays, operationLabel, platformNames, publisherState, retryLabel, successRate } from './admin-format'
import { describe as describeError } from '@/lib/report-error'

const NOW = Date.parse('2026-12-02T10:00:00Z')
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString()

describe('publisher state on the admin page (HPD-183)', () => {
  it('is running when it reported in the last 10 minutes', () => {
    expect(publisherState(minutesAgo(0.2), NOW)).toEqual({ ok: true, text: 'Running: last run just now' })
    expect(publisherState(minutesAgo(9), NOW).ok).toBe(true)
  })
  it('has stopped after more than 10 minutes, or never ran', () => {
    expect(publisherState(minutesAgo(11), NOW)).toEqual({ ok: false, text: 'Stopped: last run 11 min ago' })
    expect(publisherState(null, NOW)).toEqual({ ok: false, text: 'Has not reported a run yet' })
  })
})

describe('plain words', () => {
  it('says how long ago', () => {
    expect(ago(null, NOW)).toBe('never')
    expect(ago(minutesAgo(90), NOW)).toBe('2 h ago')
    expect(ago(minutesAgo(60 * 72), NOW)).toBe('3 days ago')
  })
  it('success rate leaves retries out and handles no attempts', () => {
    expect(successRate(0, 0)).toBe('No attempts yet')
    expect(successRate(9, 1)).toBe('90%')
  })
  it('names audit events', () => {
    expect(eventLabel('account_suspended')).toBe('Account suspended')
    expect(eventLabel('something_new')).toBe('something_new')
  })
})

describe('browser error reports leave personal details out', () => {
  it('removes email addresses and long tokens', () => {
    const msg = describeError(new Error('Failed for jane.doe@example.com with key eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdef'))
    expect(msg).toBe('Error: Failed for [email] with key [token]')
  })
  it('keeps it short', () => {
    expect(describeError('word '.repeat(150))).toHaveLength(500)
  })
})

describe('sign-up chart', () => {
  it('always shows 30 days, with empty days at 0', () => {
    const series = lastThirtyDays([{ day: '2026-12-01', count: 2 }], NOW)
    expect(series).toHaveLength(30)
    expect(series[29]).toEqual({ day: '2026-12-02', count: 0 })
    expect(series[28]).toEqual({ day: '2026-12-01', count: 2 })
  })
})

describe('failure log wording (HPD-219)', () => {
  it('names where a failure came from', () => {
    const ai = (status: string, error_code: string | null, message: string | null) => failureSource({ kind: 'ai', status, error_code, message })
    const pub = (error_code: string | null, message: string | null) => failureSource({ kind: 'publish', status: 'failed', error_code, message })
    expect(ai('clarification', 'needs_clarification', null)).toBe('Unclear idea (not a failure)')
    expect(ai('failed', 'not_configured', 'OPENAI_BAD_KEY: OpenAI refused the API key (401)')).toBe('AI settings or account')
    expect(ai('failed', 'ai_busy', 'OpenAI rate limit (429)')).toBe('AI provider busy')
    expect(ai('failed', 'ai_failed', 'The reply could not be read as drafts')).toBe('AI processing')
    expect(ai('failed', 'server_error', null)).toBe('Server')
    expect(pub('linkedin_expired', 'Publish now: LinkedIn refused the access (401).')).toBe('Authentication')
    expect(pub(null, 'Your LinkedIn connection expired. Reconnect it in Settings, then schedule the post again.')).toBe('Authentication')
    expect(pub('comment_not_allowed', 'Comment: LinkedIn did not allow it (403).')).toBe('Permissions')
    expect(pub('linkedin_rate_limited', 'LinkedIn refused the post (429).')).toBe('API limits')
    expect(pub(null, 'LinkedIn would not accept the image. Try a different image. Nothing was posted.')).toBe('Platform integration')
  })

  it('says whether it was retried and how that went', () => {
    expect(retryLabel({ kind: 'ai', attempts: 2, later_status: 'succeeded', later_at: '2026-12-19T10:00:00Z' }))
      .toBe('AI called 2 times in this request. Tried again: succeeded.')
    expect(retryLabel({ kind: 'ai', attempts: 0, later_status: null, later_at: null })).toBe('Stopped before the AI was called. Not tried again yet.')
    expect(retryLabel({ kind: 'publish', attempts: 3, later_status: 'published', later_at: 'x' })).toBe('Attempt 3. Tried again: published.')
  })

  it('names platforms and operations', () => {
    expect(platformNames('linkedin,x')).toBe('LinkedIn, X')
    expect(platformNames(null)).toBe('')
    expect(operationLabel('publish_comment')).toBe('Post a follow-up comment')
    expect(failureStatusLabel('clarification')).toBe('Asked to clarify')
  })
})
