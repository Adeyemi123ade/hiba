import { describe, expect, it } from 'vitest'
import { ago, eventLabel, lastThirtyDays, publisherState, successRate } from './admin-format'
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
